import type { AccessState } from "@/core/authz/Access";
import type { AssignmentState } from "@/core/authz/Assignment";
import { assignmentChangesOf, type AssignmentReader } from "@/core/authz/AssignmentChanges";
import { createPolicy, type PolicyContext } from "@/core/authz/Policy";

import type { Authorization, AuthorizeRequest, Effect, Loader } from "@/shared/core/app/server/CommandBus";
import { Command } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

export type AccessControl = {
  authorize: (request: AuthorizeRequest) => Promise<Authorization>;
  effects: (event: StoredEvent) => Promise<Effect[]>;
};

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
