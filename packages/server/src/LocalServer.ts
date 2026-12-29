import { startCommandSide } from "@/command/CommandSide";
import type { Connection, ServerMessage } from "@/core/app/common/Connection";
import { createQuerySide, type QuerySide } from "@/query/QuerySide";
import type { DispatchResult } from "@/shared/core/app/server/CommandBus";
import { createGuestRegistry, type GuestSession } from "@/shared/core/app/server/Guests";
import type { Actor } from "@/shared/core/es/Actor";
import type { AnyCommand, Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";
import { createMemoryEventStore } from "@/shared/core/infra/EventStore";

export type ServerListener = (events: readonly StoredEvent[]) => void;

export type LocalServer = {
  /** `actor` is trusted, not authenticated. */
  dispatch: (target: Target, command: AnyCommand, actor: Actor) => Promise<DispatchResult>;
  /**
   * A new guest when `token` is missing or unknown. The client keeps the one it is given to come back as the same
   * guest.
   */
  signInAsGuest: (token: string | undefined) => GuestSession;
  connect: (actor: Actor, deliver: (message: ServerMessage) => void) => Connection;
  history: QuerySide["history"];
  pastBody: QuerySide["pastBody"];
  /** Starts with every event stored so far. */
  follow: (listener: ServerListener) => () => void;
  log: () => readonly StoredEvent[];
  stop: () => void;
};

export const startLocalServer = (): LocalServer => {
  const store = createMemoryEventStore();
  const query = createQuerySide();
  const command = startCommandSide({ store, sink: query });
  const log: StoredEvent[] = [];
  const listeners = new Set<ServerListener>();
  const unsubscribe = store.subscribe((events) => {
    log.push(...events);
    for (const listener of listeners) listener(events);
  });
  const guests = createGuestRegistry();

  return {
    dispatch: command.dispatch,
    signInAsGuest: (token) => guests.resume(token),
    connect: query.connect,
    history: query.history,
    pastBody: query.pastBody,
    follow: (listener) => {
      listener([...log]);
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    log: () => log,
    stop: () => {
      command.stop();
      unsubscribe();
      listeners.clear();
    },
  };
};
