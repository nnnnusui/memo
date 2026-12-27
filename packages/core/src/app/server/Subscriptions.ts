import { createDiscoveryIndex, type DiscoveryQuery } from "@/core/domain/readModel/DiscoveryIndex";
import type { Span } from "@/core/domain/model/Piece";
import type { Actor } from "@/shared/core/es/Actor";
import type { Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import type { EventStore } from "@/shared/core/infra/EventStore";

import { createAssignmentIndex } from "./AssignmentIndex";

/**
 * What the server sends a connection:
 *
 * - `events`: the next events of a subscribed stream, in revision order and without gaps, with the text of the pieces
 *   their `rangePlaced` places, since those were written in another stream. The first after a subscribe is sent even
 *   with no events, once the client has every event stored, so it knows its state is the server's.
 * - `answer`: the IDs that answer a watched query, sent when they change.
 * - `forget`: the actor may no longer read a stream they were sent events of, so the client drops what it holds of it.
 *   If they may read it again, its events follow from the first.
 */
export type ServerMessage
  = | { kind: "events"; stream: string; events: StoredEvent[]; pieces: Record<string, string> }
    | { kind: "answer"; watch: string; ids: string[] }
    | { kind: "forget"; stream: string };

/** One stream to subscribe to, with the revision the client already has. */
export type StreamFrom = { stream: string; after: number };

/** The requests of one connection, the ones a WebSocket will carry. */
export type Connection = {
  subscribe: (streams: readonly StreamFrom[]) => void;
  unsubscribe: (streams: readonly string[]) => void;
  /** Watches `query` under the client's own `id`, which its answers name. */
  watch: (id: string, query: DiscoveryQuery) => void;
  unwatch: (id: string) => void;
  close: () => void;
};

export type SubscriptionHub = {
  connect: (actor: Actor, deliver: (message: ServerMessage) => void) => Connection;
  stop: () => void;
};

const kindOf = (stream: string): string => stream.slice(0, stream.indexOf(":"));
const idOf = (stream: string): string => stream.slice(stream.indexOf(":") + 1);

/** The stream kind of the IDs that answer `query`. */
const answerKind = (query: DiscoveryQuery): string =>
  query.kind === "referentsOf" ? "referent" : query.kind === "chunksOfPiece" ? "textChunk" : "link";

/** `caughtUp`: whether the subscription has delivered once, so the client has every event stored then. */
type Subscription = { delivered: number; caughtUp: boolean; queue: Promise<void> };
type Watch = { query: DiscoveryQuery; last: string | undefined; queue: Promise<void> };

/**
 * Sends each connection the events of the streams it subscribes to, and the answers of the queries it watches.
 *
 * - Whether the actor may read a stream is asked at each delivery, not only when subscribing: a stream not created yet
 *   can be subscribed to, and a reader whose role is revoked gets no further events and is told to forget the stream.
 * - A delivery starts after the revision last delivered to the subscription, so events withheld while the actor could
 *   not read them follow once they can, and a replica never sees a gap.
 * - A change of grants flushes the streams of the IDs that name the access, and a change of an assignment those of its
 *   ID, so only the streams whose readers may have changed are asked about.
 * - Watched answers are recomputed after every stored event, filtered by `canRead`, and sent when they change, one
 *   at a time per watch.
 *
 * The hub follows the store from when it starts, so it starts with an empty store. `canRead` reads the latest
 * assignment, so a stream whose ID has none stored yet is withheld until it does.
 */
export const startSubscriptionHub = (p: {
  store: EventStore;
  canRead: (actor: Actor, target: Target) => Promise<boolean>;
}): SubscriptionHub => {
  const discovery = createDiscoveryIndex();
  const assignments = createAssignmentIndex();
  const pieceTexts = new Map<string, string>();
  const refreshes = new Set<(events: readonly StoredEvent[]) => void>();

  const readable = (actor: Actor, stream: string) => p.canRead(actor, { kind: kindOf(stream), id: idOf(stream) });

  const unsubscribeStore = p.store.subscribe((events) => {
    for (const event of events) {
      discovery.apply(event);
      assignments.apply(event);
      if (event.kind === "textWritten") {
        const piece = (event.payload as { piece: { id: string; text: string } }).piece;
        pieceTexts.set(piece.id, piece.text);
      }
    }
    for (const refresh of refreshes) refresh(events);
  });

  /** The text of the pieces that the `rangePlaced` events among `events` place. */
  const placedPieces = (events: readonly StoredEvent[]): Record<string, string> => {
    const pieces: Record<string, string> = {};
    for (const event of events) {
      if (event.kind !== "rangePlaced") continue;
      for (const span of (event.payload as { spans: Span[] }).spans) {
        const text = pieceTexts.get(span.piece);
        if (text !== undefined) pieces[span.piece] = text;
      }
    }
    return pieces;
  };

  const connect = (actor: Actor, deliver: (message: ServerMessage) => void): Connection => {
    const subscriptions = new Map<string, Subscription>();
    const watches = new Map<string, Watch>();

    /**
     * Delivers what `stream` holds after the last delivered revision, if the actor may read it. One at a time. The first
     * delivery of a subscription is sent even with no events, so the client knows it has caught up.
     */
    const flush = (stream: string) => {
      const subscription = subscriptions.get(stream);
      if (!subscription) return;
      subscription.queue = subscription.queue.then(async () => {
        if (subscriptions.get(stream) !== subscription) return;
        if (!(await readable(actor, stream))) {
          if (subscription.delivered === 0) return;
          subscription.delivered = 0;
          deliver({ kind: "forget", stream });
          return;
        }
        const events = await p.store.read(stream, subscription.delivered);
        if (subscriptions.get(stream) !== subscription) return;
        if (events.length === 0) {
          if (subscription.caughtUp) return;
          subscription.caughtUp = true;
          deliver({ kind: "events", stream, events, pieces: {} });
          return;
        }
        subscription.caughtUp = true;
        subscription.delivered = events[events.length - 1]!.revision;
        deliver({ kind: "events", stream, events, pieces: placedPieces(events) });
      });
    };

    /** Sends the answer of `watch` when it changed, as the actor may read it. One at a time. */
    const answer = (id: string, watch: Watch) => {
      watch.queue = watch.queue.then(async () => {
        if (watches.get(id) !== watch) return;
        const kind = answerKind(watch.query);
        const found = discovery.answer(watch.query);
        const readableIds = await Promise.all(found.map((each) => p.canRead(actor, { kind, id: each })));
        if (watches.get(id) !== watch) return;
        const ids = found.filter((_, index) => readableIds[index]);
        const key = ids.join("\n");
        if (key === watch.last) return;
        watch.last = key;
        deliver({ kind: "answer", watch: id, ids });
      });
    };

    const refresh = (events: readonly StoredEvent[]) => {
      const own = new Set(events.map((event) => event.stream));
      const idsBy = (kind: string) => new Set([...own].filter((stream) => kindOf(stream) === kind).map(idOf));
      const accesses = idsBy("access");
      const assigned = idsBy("assignment");
      for (const stream of subscriptions.keys()) {
        const id = idOf(stream);
        const access = accesses.size === 0 ? undefined : assignments.accessOf(id);
        if (own.has(stream) || assigned.has(id) || (access !== undefined && accesses.has(access))) flush(stream);
      }
      for (const [id, watch] of watches) answer(id, watch);
    };
    refreshes.add(refresh);

    return {
      subscribe: (streams) => {
        for (const { stream, after } of streams) {
          if (subscriptions.has(stream)) continue;
          subscriptions.set(stream, { delivered: after, caughtUp: false, queue: Promise.resolve() });
          flush(stream);
        }
      },
      unsubscribe: (streams) => {
        for (const stream of streams) subscriptions.delete(stream);
      },
      watch: (id, query) => {
        const watch: Watch = { query, last: undefined, queue: Promise.resolve() };
        watches.set(id, watch);
        answer(id, watch);
      },
      unwatch: (id) => {
        watches.delete(id);
      },
      close: () => {
        refreshes.delete(refresh);
        subscriptions.clear();
        watches.clear();
      },
    };
  };

  return {
    connect,
    stop: () => {
      unsubscribeStore();
      refreshes.clear();
    },
  };
};
