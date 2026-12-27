import type { AccessState } from "@/core/authz/Access";
import type { AssignmentState } from "@/core/authz/Assignment";
import { assignmentChangesOf } from "@/core/authz/AssignmentChanges";
import { canRead, createPolicy, type PolicyContext } from "@/core/authz/Policy";
import { aggregates } from "@/core/app/common/aggregates";

import type { Authorization, AuthorizeRequest, Effect } from "@/shared/core/app/server/CommandBus";
import type { Actor } from "@/shared/core/es/Actor";
import { Command, type Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";
import type { EventStore } from "@/shared/core/infra/EventStore";

import { createAssignmentIndex } from "./AssignmentIndex";

export type AccessControl = {
  /** The `authorize` hook of the command bus. */
  authorize: (request: AuthorizeRequest) => Promise<Authorization>;
  /** The `effects` of the command bus: the commands to accesses and assignments each stored event leads to. */
  effects: (event: StoredEvent) => Promise<Effect[]>;
  /** Whether `actor` may read the stream of `target`, for the subscription hub. */
  canRead: (actor: Actor, target: Target) => Promise<boolean>;
};

/**
 * Access control over `store`: it decides commands and reads by the latest assignment of each ID and the access that
 * names, loaded from their streams as it is asked. The commands that events lead to are issued by the application, with
 * the idempotency key of the event and the change, so one sent again takes effect once. Only whom a reassignment goes
 * on to is read from an index, which follows the store from when this is created, so it starts with an empty store.
 * @example
 *   const access = createAccessControl({ store });
 *   const bus = createCommandBus({ store, aggregates, authorize: access.authorize, effects: access.effects });
 */
export const createAccessControl = (p: { store: EventStore }): AccessControl => {
  const loader = <State>(kind: "access" | "assignment") => async (id: string): Promise<State | undefined> =>
    (await p.store.read(`${kind}:${id}`)).reduce<unknown>((state, event) => aggregates[kind]!.apply(state, event), undefined) as
      State | undefined;
  const load: PolicyContext["load"] = {
    assignment: loader<AssignmentState>("assignment"),
    access: loader<AccessState>("access"),
  };
  const index = createAssignmentIndex();
  p.store.subscribe((events) => {
    for (const event of events) index.apply(event);
  });
  return {
    authorize: createPolicy({ load }),
    effects: async (event) => {
      const changes = await assignmentChangesOf(event, { assignment: load.assignment, followersOf: index.followersOf });
      return changes.map(({ target, kind, payload }) => ({
        target,
        command: Command.create(kind, payload, { idempotencyKey: `${event.metadata.id}/${target.kind}/${kind}` }),
      }));
    },
    canRead: (actor, target) => canRead(load, actor, target),
  };
};
