import { AccessId, type AccessState } from "@/core/authz/Access";
import type { AssignmentState } from "@/core/authz/Assignment";
import { Role } from "@/core/authz/Role";
import { groups, type Group } from "@/shared/core/authz/Access";
import { Standing } from "@/shared/core/authz/Standing";
import { Actor } from "@/shared/core/es/Actor";
import type { Target } from "@/shared/core/es/runtime/Command";

import type { Step } from "./Annotate";
import type { Views } from "./Referents";

const assignmentOf = (views: Views, id: string) => views.view({ kind: "assignment", id }) as AssignmentState | undefined;

/** `undefined` while the assignment is not known. */
const accessIdOf = (views: Views, id: string): AccessId | undefined => assignmentOf(views, id)?.access;

/** `undefined` while the assignment or the access is not known. */
const on = (views: Views, id: string): AccessState | undefined => {
  const access = accessIdOf(views, id);
  return access && (views.view({ kind: "access", id: access }) as AccessState | undefined);
};

/** The streams that `roleOf` reads, as far as they are known. */
const targetsOf = (views: Views, id: string): Target[] => {
  const access = accessIdOf(views, id);
  return [{ kind: "assignment", id }, ...(access ? [{ kind: "access", id: access }] : [])];
};

/**
 * `user` is `undefined` for a reader who is not signed in. What the domain allows the creator of a comment is left out.
 * @example
 *   Grants.roleOf(session, chunk, "B"); // "editor"
 */
const roleOf = (views: Views, id: string, user: string | undefined): Role | undefined =>
  // Who an anonymous actor is does not matter to their role, so any name stands for them.
  Standing.on(Role, on(views, id), user === undefined ? Actor.anonymous("") : Actor.user(user));

const users = (views: Views, id: string): string[] => Object.keys(on(views, id)?.grants ?? {}).sort();

/**
 * None while the access that `id` has is not known. The new one starts with the same grants, and is granted in full
 * before it is assigned, so that no reader loses `id` on the way.
 */
const separate = (views: Views, id: string, owner: string): Step[] => {
  const assignment = assignmentOf(views, id);
  const current = on(views, id);
  if (!assignment || !current) return [];
  const access = AccessId.generate();
  const target = { kind: "access", id: access };
  return [
    { target, kind: "create", payload: { workspace: assignment.workspace, owner } },
    ...Object.entries(current.grants).filter(([user]) => user !== owner)
      .map(([user, role]): Step => ({ target, kind: "grant", payload: { user, role } })),
    ...groups.flatMap((group: Group): Step[] => {
      const role = current.groups[group];
      return role === undefined ? [] : [{ target, kind: "grantGroup", payload: { group, role } }];
    }),
    { target: { kind: "assignment", id }, kind: "assign", payload: { access, from: assignment.access } },
  ];
};

export const Grants = { accessIdOf, on, targetsOf, roleOf, users, separate };
