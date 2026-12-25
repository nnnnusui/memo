import type { Actor } from "./Actor";
import type { StoredEvent } from "./runtime/Event";

/** Who sent the command an event came from, and when the event was made. */
export type Stamp = { actor?: Actor; at: number };

/**
 * What every stream tells of itself, apart from its aggregate's state: its revision, who created it and when, from its
 * first event, and who changed it last and when, from its last event, the system's included. They are read from the
 * metadata the same way for every stream, so no aggregate keeps them in its state; one that needs another meaning,
 * such as the last edit by a user, keeps that in its own state.
 * @example
 * ```ts
 * const facts = events.reduce(Facts.apply, Facts.empty);
 * Actor.same(facts.created?.actor, actor); // whether `actor` created the stream
 * ```
 */
export type StreamFacts = { revision: number; created?: Stamp; updated?: Stamp };

const stampOf = (event: StoredEvent): Stamp => ({
  ...(event.metadata.actor === undefined ? {} : { actor: event.metadata.actor }),
  at: event.metadata.timestamp,
});

export const Facts = {
  /** The facts of a stream that holds no event. */
  empty: { revision: 0 } as StreamFacts,
  /** `facts` with the next event of its stream taken in. */
  apply: (facts: StreamFacts, event: StoredEvent): StreamFacts => {
    const stamp = stampOf(event);
    return { revision: event.revision, created: facts.created ?? stamp, updated: stamp };
  },
};
