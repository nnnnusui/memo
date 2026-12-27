import type { StoredEvent } from "./Event";

/** What stored events are sent to, across a boundary where the store cannot be read. */
export type EventSink = {
  /**
   * Takes `events`, sent at least once, with those of each stream in revision order. The receiver skips what it holds,
   * and rejects a batch that leaves a gap in a stream without taking any of it, so that it is sent again whole.
   */
  receive: (events: readonly StoredEvent[]) => Promise<void>;
};
