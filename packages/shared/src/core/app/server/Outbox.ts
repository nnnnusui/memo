import type { StoredEvent } from "../../es/runtime/Event";
import type { EventSink } from "../../es/runtime/EventSink";
import type { EventFeed } from "../../infra/EventStore";

export type Outbox = {
  errors: () => readonly unknown[];
  stop: () => void;
};

/**
 * A batch the sink rejects is sent again, before the later ones, when the next one is stored. Those not yet accepted
 * are kept in memory only.
 */
export const startOutbox = (p: { feed: EventFeed; sink: EventSink }): Outbox => {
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

  const unsubscribe = p.feed.subscribe((events) => {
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
