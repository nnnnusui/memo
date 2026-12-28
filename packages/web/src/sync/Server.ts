import type { Connection, ServerMessage } from "@/core/app/common/Connection";
import type { Topic } from "@/core/app/common/Topic";
import type { Actor } from "@/shared/core/es/Actor";
import type { AnyCommand, Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import type { GuestTokenStore } from "./GuestToken";

export type Answer = { ok: true; events: readonly StoredEvent[] } | { ok: false; error: unknown };

/** `retry` reads now what could not be read, rather than after the delay it waits. */
export type ServerConnection = Connection & { retry?: () => void };

export type Server = {
  dispatch: (target: Target, command: AnyCommand, actor: Actor) => Promise<Answer>;
  signInAsGuest: (token: string | undefined) => { token: string; actor: Actor } | Promise<{ token: string; actor: Actor }>;
  /**
   * `onFailing` is called with all the topics whose reading keeps failing, each time they change. The connection goes
   * on trying to read them.
   */
  connect: (actor: Actor, deliver: (message: ServerMessage) => void, onFailing?: (topics: ReadonlySet<Topic>) => void) => ServerConnection;
};

/** Saves the token that the server answers with. */
export const signInAsGuest = async (server: Server, store: GuestTokenStore): Promise<Actor> => {
  const { token, actor } = await server.signInAsGuest(store.load());
  store.save(token);
  return actor;
};
