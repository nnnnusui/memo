import { Actor } from "@/shared/core/es/Actor";
import { Command } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";
import type { CommandBus } from "@/shared/core/app/server/CommandBus";
import type { EventFeed } from "@/shared/core/infra/EventStore";

import type { ReferentId } from "@/core/domain/id";
import { createNameIndex } from "@/core/domain/readModel/NameIndex";

export type NameDerivation = {
  idle: () => Promise<void>;
  errors: () => readonly unknown[];
  stop: () => void;
};

export const startNameDerivation = (p: { feed: EventFeed; bus: CommandBus }): NameDerivation => {
  const index = createNameIndex();
  /** Newer than what the index has stored, until the event of a sent name comes back. */
  const sent = new Map<ReferentId, string | undefined>();
  const errors: unknown[] = [];
  let queue = Promise.resolve();

  const handle = async (events: readonly StoredEvent[]) => {
    const changed = new Map<ReferentId, StoredEvent>();
    for (const event of events) for (const referent of index.apply(event)) changed.set(referent, event);
    for (const [referent, cause] of changed) {
      if (!index.live(referent)) continue;
      const name = index.derive(referent);
      const last = sent.has(referent) ? sent.get(referent) : index.stored(referent);
      if (name === last) continue;
      sent.set(referent, name);
      const command = Command.create("deriveName", { name: name ?? null }, {
        idempotencyKey: `${cause.metadata.id}/name/${referent}`,
        now: cause.metadata.timestamp,
      });
      await p.bus.dispatch({ kind: "referent", id: referent }, command, Actor.system);
    }
  };

  const unsubscribe = p.feed.subscribe((events) => {
    queue = queue.then(() => handle(events)).catch((error: unknown) => {
      errors.push(error);
    });
  });

  return {
    idle: async () => {
      for (;;) {
        const current = queue;
        await current;
        if (current === queue) return;
      }
    },
    errors: () => errors,
    stop: unsubscribe,
  };
};
