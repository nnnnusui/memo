/**
 * Who sends a command: a user, named by the connection the server authenticated; anonymous, a guest whose connection
 * is not signed in, named by the guest ID the server issued it; or the system, for the commands a process manager
 * sends. The server sets it; a client never chooses it. Anonymous and the system are kinds of their own, so no user
 * name can claim them.
 * @example
 *   const actor: Actor = Actor.user("alice");
 */
export type Actor = { kind: "user"; id: string } | { kind: "anonymous"; id: string } | { kind: "system" };

const user = (id: string): Actor => ({ kind: "user", id });

const anonymous = (id: string): Actor => ({ kind: "anonymous", id });

const system: Actor = { kind: "system" };

/**
 * Whether `a` and `b` are the same user or the same guest, such as a node's creator and the actor at hand. The
 * system is never the same as anyone, so nothing the system creates belongs to it.
 * @example
 *   Actor.same(Actor.user("guest-1"), Actor.anonymous("guest-1")); // false: a user and a guest
 */
const same = (a: Actor | undefined, b: Actor | undefined): boolean =>
  a !== undefined && b !== undefined && a.kind !== "system" && a.kind === b.kind && a.id === (b as { id: string }).id;

/**
 * Whether `a` and `b` are one actor, the system included: who sent a command, as the command bus matches an idempotency
 * key only among the commands of the actor who sends it.
 * @example
 *   Actor.is(Actor.system, Actor.system); // true, while `Actor.same` gives false
 */
const is = (a: Actor | undefined, b: Actor | undefined): boolean =>
  a !== undefined && b !== undefined && (a.kind === "system" ? b.kind === "system" : same(a, b));

export const Actor = { user, anonymous, system, same, is };
