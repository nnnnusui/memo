import type { AnyEvent, StoredEvent } from "@/shared/core/es/runtime/Event";


export type AppendResult = { ok: true; version: number } | { ok: false; error: { kind: "versionConflict"; actual: number } };

export type EventListener = (events: readonly StoredEvent[]) => void;

/**
 * Where events are kept. This is the whole contract a store must meet, so an adapter for Durable Object storage, or
 * for a database, implements only these.
 */
export type EventStore = {
  /** The events of `stream` after version `after`, in order. */
  read: (stream: string, after?: number) => Promise<StoredEvent[]>;
  /** Appends `events` if the stream is still at `expectedVersion`, and notifies the listeners. */
  append: (stream: string, expectedVersion: number, events: readonly AnyEvent[]) => Promise<AppendResult>;
  /** Calls `listener` with the events of every later append. Returns the function that stops it. */
  subscribe: (listener: EventListener) => () => void;
};

/** An event store in memory, for tests and local development. */
export const createMemoryEventStore = (): EventStore => {
  const streams = new Map<string, StoredEvent[]>();
  const listeners = new Set<EventListener>();
  return {
    read: async (stream, after = 0) => (streams.get(stream) ?? []).slice(after),
    append: async (stream, expectedVersion, events) => {
      const current = streams.get(stream) ?? [];
      if (current.length !== expectedVersion) {
        return { ok: false, error: { kind: "versionConflict", actual: current.length } };
      }
      const stored = events.map((event, index) => ({ ...event, stream, version: expectedVersion + index + 1 }));
      streams.set(stream, [...current, ...stored]);
      for (const listener of listeners) listener(stored);
      return { ok: true, version: expectedVersion + events.length };
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};
