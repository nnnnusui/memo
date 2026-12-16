import { createPolicy } from "@/core/domain/access/Policy";
import { AccessIndex } from "@/core/domain/readModel/AccessIndex";
import type { Target } from "@/shared/core/es/runtime/Command";

import type { Authorization, AuthorizeRequest } from "@/shared/core/app/server/CommandBus";
import type { EventStore } from "@/shared/core/infra/EventStore";

export type AccessControl = {
  /** The `authorize` hook of the command bus. */
  authorize: (request: AuthorizeRequest) => Promise<Authorization>;
  /** The access index as built so far. */
  index: () => AccessIndex;
  stop: () => void;
};

/**
 * Keeps the access index of `store` up to date and decides commands by the domain's policy over it. `load` gives the
 * current state of an aggregate, such as the command bus's `load`.
 *
 * The index follows the events appended from now on, so it starts with an empty store; a server over a store that
 * already holds events would build it from them first.
 * @example
 *   const access = startAccessControl({ store, load: async (target) => (await bus.load(target)).state });
 *   const bus = createCommandBus({ store, aggregates, authorize: access.authorize });
 */
export const startAccessControl = (p: {
  store: EventStore;
  load: (target: Target) => Promise<unknown>;
}): AccessControl => {
  let index = AccessIndex.empty;
  const stop = p.store.subscribe((events) => {
    for (const event of events) index = AccessIndex.apply(index, event);
  });
  return { authorize: createPolicy({ index: () => index, load: p.load }), index: () => index, stop };
};
