/**
 * Who sends a command: a user, named by the connection the server authenticated, or the system, for the commands a
 * process manager sends. The server sets it; a client never chooses it. The system is its own kind, so no user name
 * can claim it.
 * @example
 *   const actor: Actor = Actor.user("alice");
 */
export type Actor = { kind: "user"; id: string } | { kind: "system" };

const user = (id: string): Actor => ({ kind: "user", id });

const system: Actor = { kind: "system" };

export const Actor = { user, system };
