import { Actor } from "@/shared/core/es/Actor";
import { Command } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";
import type { CommandBus } from "@/shared/core/app/server/CommandBus";
import type { EventStore } from "@/shared/core/infra/EventStore";

import type { ReferentId } from "@/core/domain/id";
import { createNameIndex } from "@/core/domain/readModel/NameIndex";

export type NameDerivation = {
  /** Resolves once every event received so far has been handled, and the names it sent are stored. */
  idle: () => Promise<void>;
  /** Failures that stopped the handling of a batch, such as a store that could not append. */
  errors: () => readonly unknown[];
  stop: () => void;
};

/**
 * Keeps each referent's derived name in step with the body of its details: it follows the events of `store` in a name
 * index and, when an event changes the name a referent derives, sends it `deriveName` as the system actor, which only
 * the system may send. It reads what the server stored, so the name follows the final text whoever wrote it, and it
 * sends a name only when it differs from the one the referent holds and from the last it sent, so typing further in
 * the body sends nothing. The command ID comes from the event, so a retry is recognized as the same command.
 *
 * Like the process runner, it handles events one batch at a time, in the order they arrive, and keeps its index in
 * memory, so it starts with an empty store.
 */
export const startNameDerivation = (p: { store: EventStore; bus: CommandBus }): NameDerivation => {
  const index = createNameIndex();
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

  const unsubscribe = p.store.subscribe((events) => {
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
