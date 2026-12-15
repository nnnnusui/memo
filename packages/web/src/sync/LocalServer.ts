import { aggregates } from "@/domain/aggregates";
import { CrossSectionMove } from "@/domain/move/CrossSectionMove";
import { startAccessControl } from "@/server/AccessControl";
import { createCommandBus, type DispatchResult } from "@/server/CommandBus";
import { createMemoryEventStore } from "@/server/EventStore";
import { createProcessRunner } from "@/server/ProcessRunner";
import type { Actor } from "@/shared/core/es/Actor";
import type { AnyCommand, Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

/** Receives stored events in the order they were stored. */
export type ServerListener = (events: readonly StoredEvent[]) => void;

/**
 * The server, run inside the page until there is a network server: the command bus over an in-memory store, checked
 * by access control, and the cross-section move process. Clients reach it only through `dispatch` and `follow`, the two operations a WebSocket
 * connection will carry.
 */
export type LocalServer = {
  /** Handles `command` as sent by `actor`, the one the connection would have authenticated. */
  dispatch: (target: Target, command: AnyCommand, actor: Actor) => Promise<DispatchResult>;
  /** Calls `listener` with every event stored so far, then with each later one. Returns the function that stops it. */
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
  const bus = createCommandBus({ store, aggregates, authorize: access.authorize });
  const log: StoredEvent[] = [];
  const listeners = new Set<ServerListener>();
  const unsubscribe = store.subscribe((events) => {
    log.push(...events);
    for (const listener of listeners) listener(events);
  });
  const runner = createProcessRunner({ store, bus, process: CrossSectionMove });

  return {
    dispatch: (target, command, actor) => bus.dispatch(target, command, actor),
    follow: (listener) => {
      listener([...log]);
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    log: () => log,
    stop: () => {
      runner.stop();
      access.stop();
      unsubscribe();
      listeners.clear();
    },
  };
};
