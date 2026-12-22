import { aggregates } from "@/core/app/common/aggregates";
import { canRead } from "@/core/authz/Policy";
import { CrossChunkMove } from "@/core/domain/editing/CrossChunkMove";
import { SectionRemoval } from "@/core/domain/model/SectionRemoval";
import { startNameDerivation } from "@/core/app/server/NameDerivation";
import { startAccessControl } from "@/core/app/server/AccessControl";
import { createCommandBus, type DispatchResult } from "@/shared/core/app/server/CommandBus";
import { createMemoryEventStore } from "@/shared/core/infra/EventStore";
import { createGuestRegistry, type GuestSession } from "@/shared/core/app/server/Guests";
import { createProcessRunner } from "@/shared/core/app/server/ProcessRunner";
import { startSubscriptionHub, type Connection, type ServerMessage } from "@/core/app/server/Subscriptions";
import type { Actor } from "@/shared/core/es/Actor";
import type { AnyCommand, Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

/** Receives stored events in the order they were stored. */
export type ServerListener = (events: readonly StoredEvent[]) => void;

/**
 * The server, run inside the page until there is a network server: the command bus over an in-memory store, checked
 * by access control, the subscription hub, the processes of cross-chunk moves, of removing sections and of derived names, and the guests it issued. Clients reach it through `dispatch` and
 * `connect`, the operations a WebSocket connection will carry.
 */
export type LocalServer = {
  /** Handles `command` as sent by `actor`, the one the connection would have authenticated. */
  dispatch: (target: Target, command: AnyCommand, actor: Actor) => Promise<DispatchResult>;
  /**
   * Signs a client in as the guest its secret `token` names, or as a new guest when the token is missing or unknown.
   * The client keeps the token it is given to come back as the same guest.
   */
  signInAsGuest: (token: string | undefined) => GuestSession;
  /**
   * Opens a connection of `actor`, as a WebSocket would: `deliver` receives the events of the streams it subscribes to
   * and the answers of the queries it watches.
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
  // The policy reads aggregates through the bus that asks it; `bus` is read only once a command arrives.
  const access = startAccessControl({ store, load: async (target) => (await bus.load(target)).state });
  const bus = createCommandBus({ store, aggregates, authorize: access.authorize, authorizationVersion: access.index });
  const hub = startSubscriptionHub({ store, canRead: (actor, target) => canRead(access.index(), actor, target) });
  const log: StoredEvent[] = [];
  const listeners = new Set<ServerListener>();
  const unsubscribe = store.subscribe((events) => {
    log.push(...events);
    for (const listener of listeners) listener(events);
  });
  const runners = [
    createProcessRunner({ store, bus, process: CrossChunkMove }),
    createProcessRunner({ store, bus, process: SectionRemoval }),
  ];
  const names = startNameDerivation({ store, bus });
  const guests = createGuestRegistry();

  return {
    dispatch: (target, command, actor) => bus.dispatch(target, command, actor),
    signInAsGuest: (token) => guests.resume(token),
    connect: (actor, deliver) => hub.connect(actor, deliver),
    follow: (listener) => {
      listener([...log]);
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    log: () => log,
    stop: () => {
      for (const runner of runners) runner.stop();
      names.stop();
      hub.stop();
      access.stop();
      unsubscribe();
      listeners.clear();
    },
  };
};
