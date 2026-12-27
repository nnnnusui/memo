import type { AccessState } from "@/core/authz/Access";
import type { AssignmentState } from "@/core/authz/Assignment";
import { assignmentChangesOf, type AssignmentReader } from "@/core/authz/AssignmentChanges";
import { createPolicy, type PolicyContext } from "@/core/authz/Policy";

import type { Authorization, AuthorizeRequest, Effect, Loader } from "@/shared/core/app/server/CommandBus";
import { Command } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

export type AccessControl = {
  /** The `authorize` hook of the command bus. */
  authorize: (request: AuthorizeRequest) => Promise<Authorization>;
  /** The `effects` of the command bus: the commands to accesses and assignments each stored event leads to. */
  effects: (event: StoredEvent) => Promise<Effect[]>;
};

/**
 * Access control: it decides commands by the assignment of each ID and the access that names, asked of `load` each
 * time. The commands that events lead to are issued by the application, with the idempotency key of the event and the
 * change, so one sent again takes effect once. `followersOf` tells whom a reassignment goes on to.
 * @example
 *   const load = createLoader({ store, aggregates });
 *   const access = createAccessControl({ load, followersOf: index.followersOf });
 *   const bus = createCommandBus({ store, aggregates, load, authorize: access.authorize, effects: access.effects });
 */
export const createAccessControl = (p: { load: Loader } & Pick<AssignmentReader, "followersOf">): AccessControl => {
  const loader = <State>(kind: "access" | "assignment") => async (id: string): Promise<State | undefined> =>
    (await p.load({ kind, id })).state as State | undefined;
  const load: PolicyContext["load"] = {
    assignment: loader<AssignmentState>("assignment"),
    access: loader<AccessState>("access"),
  };
  return {
    authorize: createPolicy({ load }),
    effects: async (event) => {
      const changes = await assignmentChangesOf(event, { assignment: load.assignment, followersOf: p.followersOf });
      return changes.map(({ target, kind, payload }) => ({
        target,
        command: Command.create(kind, payload, { idempotencyKey: `${event.metadata.id}/${target.kind}/${kind}` }),
      }));
    },
  };
};
