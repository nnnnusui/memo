/**
 * Who sends a command: a user, named by the connection the server authenticated; anonymous, for a connection that is
 * not signed in; or the system, for the commands a process manager sends. The server sets it; a client never chooses
 * it. Anonymous and the system are kinds of their own, so no user name can claim them.
 * @example
 *   const actor: Actor = Actor.user("alice");
 */
export type Actor = { kind: "user"; id: string } | { kind: "anonymous" } | { kind: "system" };

const user = (id: string): Actor => ({ kind: "user", id });

const anonymous: Actor = { kind: "anonymous" };

const system: Actor = { kind: "system" };

export const Actor = { user, anonymous, system };
