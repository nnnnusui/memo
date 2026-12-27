import { startCommandSide } from "@/command/CommandSide";
import type { Connection, ServerMessage } from "@/core/app/common/Connection";
import { createQuerySide } from "@/query/QuerySide";
import type { DispatchResult } from "@/shared/core/app/server/CommandBus";
import { createGuestRegistry, type GuestSession } from "@/shared/core/app/server/Guests";
import type { Actor } from "@/shared/core/es/Actor";
import type { AnyCommand, Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";
import { createMemoryEventStore } from "@/shared/core/infra/EventStore";

/** Receives stored events in the order they were stored. */
export type ServerListener = (events: readonly StoredEvent[]) => void;

/**
 * The server, run in the process of its clients: the command side over an in-memory store, the query side it sends its
 * events to, and the guests it issued.
 */
export type LocalServer = {
  /** Handles `command` as sent by `actor`, which is taken as given, not authenticated. */
  dispatch: (target: Target, command: AnyCommand, actor: Actor) => Promise<DispatchResult>;
  /**
   * Signs a client in as the guest its secret `token` names, or as a new guest when the token is missing or unknown.
   * The client keeps the token it is given to come back as the same guest.
   */
  signInAsGuest: (token: string | undefined) => GuestSession;
  /**
   * Opens a connection of `actor`: `deliver` receives the events of the streams it subscribes to and the answers of the
   * queries it watches.
   */
  connect: (actor: Actor, deliver: (message: ServerMessage) => void) => Connection;
  /**
   * Calls `listener` with every event stored so far, then with each later one, for the server's own event log. Returns
   * the function that stops it.
   */
  follow: (listener: ServerListener) => () => void;
  /** Every stored event, in the order it was stored. */
  log: () => readonly StoredEvent[];
  stop: () => void;
};

/** Starts a server with an empty store. */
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
