/**
 * What an actor may do in a scope. Each role includes the ones before it:
 *
 * - `viewer` reads.
 * - `commenter` adds comments, and changes or removes their own.
 * - `annotator` creates and changes annotations and referents of any kind.
 * - `editor` edits the text of documents.
 * - `owner` grants and revokes roles.
 */
export type Role = "viewer" | "commenter" | "annotator" | "editor" | "owner";

const all: readonly Role[] = ["viewer", "commenter", "annotator", "editor", "owner"];

/** Whether `role` includes `needed`. No role includes nothing. */
const includes = (role: Role | undefined, needed: Role): boolean =>
  role !== undefined && all.indexOf(role) >= all.indexOf(needed);

/** The stronger of two roles. */
const stronger = (a: Role | undefined, b: Role | undefined): Role | undefined =>
  a === undefined ? b : b === undefined ? a : includes(a, b) ? a : b;

const is = (value: unknown): value is Role => typeof value === "string" && (all as readonly string[]).includes(value);

export const Role = { all, includes, stronger, is };
