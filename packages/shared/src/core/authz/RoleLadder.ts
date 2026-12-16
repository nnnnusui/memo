/**
 * Roles in order, each including the ones before it, such as `["viewer", "editor", "owner"]`.
 * @example
 * ```ts
 * const roles = RoleLadder.of(["viewer", "editor", "owner"] as const);
 * roles.includes("owner", "editor"); // true
 * roles.stronger("viewer", undefined); // "viewer"
 * ```
 */
export type RoleLadder<R extends string> = {
  all: readonly R[];
  /** Whether `role` includes `needed`. No role includes nothing. */
  includes: (role: R | undefined, needed: R) => boolean;
  /** The stronger of two roles. */
  stronger: (a: R | undefined, b: R | undefined) => R | undefined;
  is: (value: unknown) => value is R;
};

const of = <R extends string>(all: readonly R[]): RoleLadder<R> => {
  const includes = (role: R | undefined, needed: R): boolean =>
    role !== undefined && all.indexOf(role) >= all.indexOf(needed);
  return {
    all,
    includes,
    stronger: (a, b) => (a === undefined ? b : b === undefined ? a : includes(a, b) ? a : b),
    is: (value): value is R => typeof value === "string" && (all as readonly string[]).includes(value),
  };
};

export const RoleLadder = { of };
