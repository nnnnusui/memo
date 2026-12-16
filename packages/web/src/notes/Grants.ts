import type { AccessState } from "@/core/authz/Access";
import { Role } from "@/core/authz/Role";

import type { Views } from "./Referents";

/** The roles granted on `scope` by user, or `undefined` while its access is not known or was never opened. */
const on = (views: Views, scope: string): Readonly<Record<string, Role>> | undefined =>
  (views.view({ kind: "access", id: scope }) as AccessState | undefined)?.grants;

/**
 * The role of `user` through `scopes`, ordered from the top, such as a workspace and then a document: the strongest
 * one granted on any of them. The creator rule of comments is not applied, since the client has no scope index.
 * @example
 * ```ts
 * Grants.roleOf(session, [workspace, document], "B"); // "editor" when B is a viewer of the workspace and an editor of the document
 * ```
 */
const roleOf = (views: Views, scopes: readonly string[], user: string): Role | undefined =>
  scopes.reduce<Role | undefined>((role, scope) => Role.stronger(role, on(views, scope)?.[user]), undefined);

/** The users with a role on any of `scopes`, in order of name. */
const users = (views: Views, scopes: readonly string[]): string[] =>
  [...new Set(scopes.flatMap((scope) => Object.keys(on(views, scope) ?? {})))].sort();

export const Grants = { on, roleOf, users };
