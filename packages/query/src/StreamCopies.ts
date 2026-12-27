import { aggregates } from "@/core/app/common/aggregates";
import { streamOf, type Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

export type StreamCopies = {
  /**
   * Adds `events` and returns those not held before. Throws on a gap in a stream, before it adds any, so that the
   * caller misses none of the new events when they are sent again.
   */
  add: (events: readonly StoredEvent[]) => readonly StoredEvent[];
  /** The events of `stream` after revision `after`, in order. */
  read: (stream: string, after: number) => StoredEvent[];
  /** The state of `target` after every event held, or `undefined` before the first. */
  state: (target: Target) => unknown;
};

/** `folded`: how many of `events` are applied to `state`. */
type Copy = { events: StoredEvent[]; state: unknown; folded: number };

/** Copies of the streams, built from the events they are given and kept in memory. */
export const createStreamCopies = (): StreamCopies => {
  const copies = new Map<string, Copy>();

  return {
    add: (events) => {
      const revisions = new Map<string, number>();
      const added = events.filter(({ stream, revision }) => {
        const held = revisions.get(stream) ?? copies.get(stream)?.events.length ?? 0;
        if (revision <= held) return false;
        if (revision > held + 1) throw new Error(`${stream}: expected revision ${held + 1}, got ${revision}`);
        revisions.set(stream, revision);
        return true;
      });
      for (const event of added) {
        const copy = copies.get(event.stream) ?? { events: [], state: undefined, folded: 0 };
        copy.events.push(event);
        copies.set(event.stream, copy);
      }
      return added;
    },
    read: (stream, after) => copies.get(stream)?.events.slice(after) ?? [],
    state: (target) => {
      const copy = copies.get(streamOf(target));
      const aggregate = aggregates[target.kind];
      if (!copy || !aggregate) return undefined;
      for (; copy.folded < copy.events.length; copy.folded++) copy.state = aggregate.apply(copy.state, copy.events[copy.folded]!);
      return copy.state;
    },
  };
};
