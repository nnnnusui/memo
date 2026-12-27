import type { DiscoveryQuery } from "@/core/domain/readModel/DiscoveryIndex";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

/**
 * What the server sends a connection:
 *
 * - `events`: the next events of a subscribed stream, in revision order and without gaps, with the text of the pieces
 *   their `rangePlaced` places, since those were written in another stream. The first after a subscribe is sent even
 *   with no events, once the client has every event the query side holds, so it knows it has caught up.
 * - `state`: a subscribed stream after its event `revision`, in place of the events up to there, with the text of the
 *   pieces it places. `commands` are the latest commands whose events it holds. The client has caught up with it.
 * - `answer`: the IDs that answer a watched query, sent when they change.
 * - `forget`: the actor may no longer read a stream they were sent events of, so the client drops what it holds of it.
 *   If they may read it again, its events follow from the first.
 */
export type ServerMessage
  = | { kind: "events"; stream: string; events: StoredEvent[]; pieces: Record<string, string> }
    | { kind: "state"; stream: string; state: unknown; revision: number; commands: string[]; pieces: Record<string, string> }
    | { kind: "answer"; watch: string; ids: string[] }
    | { kind: "forget"; stream: string };

/** One stream to subscribe to, with the revision the client already has. */
export type StreamFrom = { stream: string; after: number };

/** */
export type Connection = {
  subscribe: (streams: readonly StreamFrom[]) => void;
  unsubscribe: (streams: readonly string[]) => void;
  /** Watches `query` under the client's own `id`, which its answers name. */
  watch: (id: string, query: DiscoveryQuery) => void;
  unwatch: (id: string) => void;
  close: () => void;
};
