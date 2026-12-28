/** `anonymous` and `system` are kinds of their own, so that no user name can claim them. */
export type Actor = { kind: "user"; id: string } | { kind: "anonymous"; id: string } | { kind: "system" };

const user = (id: string): Actor => ({ kind: "user", id });

const anonymous = (id: string): Actor => ({ kind: "anonymous", id });

const system: Actor = { kind: "system" };

/** Never true for the system, so that nothing the system creates belongs to it. */
const same = (a: Actor | undefined, b: Actor | undefined): boolean =>
  a !== undefined && b !== undefined && a.kind !== "system" && a.kind === b.kind && a.id === (b as { id: string }).id;

/** Unlike `same`, true for the system too. */
const is = (a: Actor | undefined, b: Actor | undefined): boolean =>
  a !== undefined && b !== undefined && (a.kind === "system" ? b.kind === "system" : same(a, b));

export const Actor = { user, anonymous, system, same, is };
