import type { StoredEvent } from "./Event";

export type EventSink = {
  /**
   * The events of each stream come in revision order, each at least once. A receiver skips what it holds, and rejects a
   * batch that leaves a gap without taking any of it, so that it is sent again whole.
   */
  receive: (events: readonly StoredEvent[]) => Promise<void>;
};
