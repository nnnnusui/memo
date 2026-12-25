import type { AccessState } from "@/core/authz/Access";
import { accessChangesOf } from "@/core/authz/AccessChanges";
import { canRead, createPolicy } from "@/core/authz/Policy";
import { aggregates } from "@/core/app/common/aggregates";

import type { Authorization, AuthorizeRequest, Effect } from "@/shared/core/app/server/CommandBus";
import type { Actor } from "@/shared/core/es/Actor";
import { Command, type Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";
import type { EventStore } from "@/shared/core/infra/EventStore";

export type AccessControl = {
  /** The `authorize` hook of the command bus. */
  authorize: (request: AuthorizeRequest) => Promise<Authorization>;
  /** The `effects` of the command bus: the access commands each stored domain event leads to. */
  effects: (event: StoredEvent) => Effect[];
  /** Whether `actor` may read the stream of `target`, for the subscription hub. */
  canRead: (actor: Actor, target: Target) => Promise<boolean>;
};

/**
 * Access control over `store`: it decides commands and reads by the latest access of each ID, loaded from its stream
 * as it is asked, so it keeps no index and starts over a store that already holds events. Access events are issued
 * by the application as effects of domain events, with the idempotency key of the event and the change, so an effect
 * sent again takes effect once.
 * @example
 *   const access = createAccessControl({ store });
 *   const bus = createCommandBus({ store, aggregates, authorize: access.authorize, effects: access.effects });
 */
export const createAccessControl = (p: { store: EventStore }): AccessControl => {
  const load = async (id: string): Promise<AccessState | undefined> =>
    (await p.store.read(`access:${id}`)).reduce<unknown>((state, event) => aggregates.access!.apply(state, event), undefined) as
      AccessState | undefined;
  return {
    authorize: createPolicy({ load }),
    effects: (event) => accessChangesOf(event).map((change) => ({
      target: { kind: "access", id: change.scope },
      command: Command.create(change.kind, change.payload, { idempotencyKey: `${event.metadata.id}/access/${change.kind}` }),
    })),
    canRead: (actor, target) => canRead(load, actor, target),
  };
};
