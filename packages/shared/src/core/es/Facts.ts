import type { Actor } from "./Actor";
import type { StoredEvent } from "./runtime/Event";

export type Stamp = { actor?: Actor; at: number };

export type StreamFacts = { revision: number; created?: Stamp; updated?: Stamp };

const stampOf = (event: StoredEvent): Stamp => ({
  ...(event.metadata.actor === undefined ? {} : { actor: event.metadata.actor }),
  at: event.metadata.timestamp,
});

export const Facts = {
  empty: { revision: 0 } as StreamFacts,
  apply: (facts: StreamFacts, event: StoredEvent): StreamFacts => {
    const stamp = stampOf(event);
    return { revision: event.revision, created: facts.created ?? stamp, updated: stamp };
  },
};
