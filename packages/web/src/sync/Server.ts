import type { Connection, ServerMessage } from "@/core/app/common/Connection";
import type { Actor } from "@/shared/core/es/Actor";
import type { AnyCommand, Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import type { GuestTokenStore } from "./GuestToken";

/** What a server answers a command. */
export type Answer = { ok: true; events: readonly StoredEvent[] } | { ok: false; error: unknown };

/** The server as its clients see it: `@/worker` over the network, or `LocalServer` in the same process in the specs. */
export type Server = {
  dispatch: (target: Target, command: AnyCommand, actor: Actor) => Promise<Answer>;
  signInAsGuest: (token: string | undefined) => { token: string; actor: Actor } | Promise<{ token: string; actor: Actor }>;
  connect: (actor: Actor, deliver: (message: ServerMessage) => void) => Connection;
};

/** The guest that `store`'s token names, saving the token the server answers with, so it comes back as the same one. */
export const signInAsGuest = async (server: Server, store: GuestTokenStore): Promise<Actor> => {
  const { token, actor } = await server.signInAsGuest(store.load());
  store.save(token);
  return actor;
};
