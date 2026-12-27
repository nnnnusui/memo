import type { StoredEvent } from "../../es/runtime/Event";
import type { EventSink } from "../../es/runtime/EventSink";
import type { EventStore } from "../../infra/EventStore";

export type Outbox = {
  /** Why the sink refused a batch, one entry per failed attempt. */
  errors: () => readonly unknown[];
  stop: () => void;
};

/**
 * Sends `sink` each batch appended to `store` from now on, one at a time, in the order they were stored. A batch the
 * sink rejects is kept, and sent again before the later ones when the next one is stored. Batches are kept in memory,
 * so those not yet accepted are lost with it.
 */
export const startOutbox = (p: { store: EventStore; sink: EventSink }): Outbox => {
  const batches: (readonly StoredEvent[])[] = [];
  const errors: unknown[] = [];
  let sending = false;
  let stopped = false;

  const send = async () => {
    if (sending) return;
    sending = true;
    try {
      while (batches.length > 0 && !stopped) {
        await p.sink.receive(batches[0]!);
        batches.shift();
      }
    } catch (error) {
      errors.push(error);
    } finally {
      sending = false;
    }
  };

  const unsubscribe = p.store.subscribe((events) => {
    batches.push(events);
    void send();
  });

  return {
    errors: () => errors,
    stop: () => {
      stopped = true;
      unsubscribe();
    },
  };
};
