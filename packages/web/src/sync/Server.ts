import type { Connection, ServerMessage } from "@/core/app/common/Connection";
import type { Topic } from "@/core/app/common/Topic";
import type { Actor } from "@/shared/core/es/Actor";
import type { AnyCommand, Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import type { GuestTokenStore } from "./GuestToken";

/** What a server answers a command. */
export type Answer = { ok: true; events: readonly StoredEvent[] } | { ok: false; error: unknown };

/** A connection. `retry` reads now what could not be read, rather than after the delay it waits. */
export type ServerConnection = Connection & { retry?: () => void };

/** The server as its clients see it: `@/worker` over the network, or `LocalServer` in the same process in the specs. */
export type Server = {
  dispatch: (target: Target, command: AnyCommand, actor: Actor) => Promise<Answer>;
  signInAsGuest: (token: string | undefined) => { token: string; actor: Actor } | Promise<{ token: string; actor: Actor }>;
  /**
   * `onFailing` is called with the topics whose reading keeps failing, all of them, each time they change. The connection
   * goes on trying to read them.
   */
  connect: (actor: Actor, deliver: (message: ServerMessage) => void, onFailing?: (topics: ReadonlySet<Topic>) => void) => ServerConnection;
};

/** The guest that `store`'s token names, saving the token the server answers with, so it comes back as the same one. */
export const signInAsGuest = async (server: Server, store: GuestTokenStore): Promise<Actor> => {
  const { token, actor } = await server.signInAsGuest(store.load());
  store.save(token);
  return actor;
};
