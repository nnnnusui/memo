import type { AnyEvent, StoredEvent } from "@/shared/core/es/runtime/Event";

export type AppendResult = { ok: true; revision: number } | { ok: false; error: { kind: "revisionConflict"; actual: number } };

export type EventListener = (events: readonly StoredEvent[]) => void;

export type EventStore = {
  read: (stream: string, after?: number) => Promise<StoredEvent[]>;
  append: (stream: string, expectedRevision: number, events: readonly AnyEvent[]) => Promise<AppendResult>;
  /** From commands of any actor, in order. */
  findByKey: (stream: string, idempotencyKey: string) => Promise<StoredEvent[]>;
};

/** For a store that runs in the same process. */
export type EventFeed = {
  subscribe: (listener: EventListener) => () => void;
};

export const createMemoryEventStore = (): EventStore & EventFeed => {
  const streams = new Map<string, StoredEvent[]>();
  const listeners = new Set<EventListener>();
  return {
    read: async (stream, after = 0) => (streams.get(stream) ?? []).slice(after),
    append: async (stream, expectedRevision, events) => {
      const current = streams.get(stream) ?? [];
      if (current.length !== expectedRevision) {
        return { ok: false, error: { kind: "revisionConflict", actual: current.length } };
      }
      const stored = events.map((event, index) => ({ ...event, stream, revision: expectedRevision + index + 1 }));
      streams.set(stream, [...current, ...stored]);
      for (const listener of listeners) listener(stored);
      return { ok: true, revision: expectedRevision + events.length };
    },
    findByKey: async (stream, idempotencyKey) =>
      (streams.get(stream) ?? []).filter((event) => event.metadata.idempotencyKey === idempotencyKey),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};
