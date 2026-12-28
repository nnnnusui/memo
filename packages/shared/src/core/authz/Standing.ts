import type { Actor } from "../es/Actor";
import type { AccessState } from "./Access";
import type { AssignmentState } from "./Assignment";
import type { RoleLadder } from "./RoleLadder";

export type AccessLoaders<R extends string, A extends object> = {
  assignment: (id: string) => Promise<AssignmentState<A> | undefined>;
  access: (accessId: string) => Promise<AccessState<R> | undefined>;
};

/** A grant of a role that is not on the ladder gives nothing. */
const on = <R extends string>(roles: RoleLadder<R>, access: AccessState<R> | undefined, actor: Actor): R | undefined => {
  if (!access || actor.kind === "system") return undefined;
  const known = (role: unknown): R | undefined => (roles.is(role) ? role : undefined);
  const everyone = known(access.groups.everyone);
  if (actor.kind !== "user") return everyone;
  return roles.stronger(roles.stronger(known(access.grants[actor.id]), known(access.groups.signedIn)), everyone);
};

const of = async <R extends string, A extends object>(
  roles: RoleLadder<R>, load: AccessLoaders<R, A>, actor: Actor, id: string,
): Promise<R | undefined> => {
  const assignment = await load.assignment(id);
  return assignment && on(roles, await load.access(assignment.access), actor);
};

export const Standing = { on, of };
