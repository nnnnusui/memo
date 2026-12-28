/** In order, each role including the ones before it. */
export type RoleLadder<R extends string> = {
  all: readonly R[];
  includes: (role: R | undefined, needed: R) => boolean;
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
