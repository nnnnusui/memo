import type { AccessState } from "@/core/authz/Access";
import type { Group } from "@/shared/core/authz/Access";
import { Role } from "@/core/authz/Role";

import type { Views } from "./Referents";

const accessOf = (views: Views, scope: string) => views.view({ kind: "access", id: scope }) as AccessState | undefined;

/** The access of `scope` once it is opened, as an access that is not inherits every role and grants none. */
const openedOf = (views: Views, scope: string) => {
  const access = accessOf(views, scope);
  return access?.opened ? access : undefined;
};

/** The roles granted on `scope` by user, or `undefined` while its access is not known or was never opened. */
const on = (views: Views, scope: string): Readonly<Record<string, Role>> | undefined => openedOf(views, scope)?.grants;

/** The roles granted on `scope` to groups, or `undefined` while its access is not known or was never opened. */
const groupsOn = (views: Views, scope: string): Readonly<Partial<Record<Group, Role>>> | undefined =>
  openedOf(views, scope)?.groups;

/** The role of `group` through `scopes`, ordered from the top: the strongest one it is granted on any of them. */
const groupRoleOf = (views: Views, scopes: readonly string[], group: Group): Role | undefined =>
  scopes.reduce<Role | undefined>((role, scope) => Role.stronger(role, groupsOn(views, scope)?.[group]), undefined);

/**
 * The role of `user` through `scopes`, ordered from the top, such as a workspace and then a document: the strongest
 * one granted on any of them to the user, to signed-in users, or to everyone. A `user` of `undefined` is a reader
 * who is not signed in, who holds only what everyone is granted. The creator rule of comments is not applied, since
 * the client has no scope index.
 * @example
 * ```ts
 * Grants.roleOf(session, [workspace, document], "B"); // "editor" when B is a viewer of the workspace and an editor of the document
 * ```
 */
const roleOf = (views: Views, scopes: readonly string[], user: string | undefined): Role | undefined =>
  scopes.reduce<Role | undefined>((role, scope) => {
    const groups = groupsOn(views, scope);
    const own = user === undefined ? undefined : Role.stronger(on(views, scope)?.[user], groups?.signedIn);
    return Role.stronger(role, Role.stronger(own, groups?.everyone));
  }, undefined);

/** The users with a role on any of `scopes`, in order of name. */
const users = (views: Views, scopes: readonly string[]): string[] =>
  [...new Set(scopes.flatMap((scope) => Object.keys(on(views, scope) ?? {})))].sort();

export const Grants = { on, groupsOn, groupRoleOf, roleOf, users };
