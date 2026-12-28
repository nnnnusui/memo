import type { DiscoveryQuery } from "@/core/domain/readModel/DiscoveryIndex";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

/**
 * - `events`: in revision order and without gaps. `pieces` are the texts that its `rangePlaced` events place, as those
 *   were written in another stream. The first after a subscribe is sent even with no events, so that the client knows
 *   it has caught up.
 * - `state`: the stream after its event `revision`, in place of the events up to there. `commands` are the latest whose
 *   events it holds.
 * - `forget`: if the actor may read the stream again, its events follow from the first.
 */
export type ServerMessage
  = | { kind: "events"; stream: string; events: StoredEvent[]; pieces: Record<string, string> }
    | { kind: "state"; stream: string; state: unknown; revision: number; commands: string[]; pieces: Record<string, string> }
    | { kind: "answer"; watch: string; ids: string[] }
    | { kind: "forget"; stream: string };

/** `after`: the revision that the client already has. */
export type StreamFrom = { stream: string; after: number };

export type Connection = {
  subscribe: (streams: readonly StreamFrom[]) => void;
  unsubscribe: (streams: readonly string[]) => void;
  /** `id` is the client's own, which the answers name. */
  watch: (id: string, query: DiscoveryQuery) => void;
  unwatch: (id: string) => void;
  close: () => void;
};
