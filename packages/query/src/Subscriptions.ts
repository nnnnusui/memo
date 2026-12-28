import { createDiscoveryIndex, type DiscoveryQuery } from "@/core/domain/readModel/DiscoveryIndex";
import type { Span } from "@/core/domain/model/Piece";
import type { Connection, ServerMessage } from "@/core/app/common/Connection";
import type { AssignmentState } from "@/core/authz/Assignment";
import type { Actor } from "@/shared/core/es/Actor";
import type { Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import type { StreamCopies } from "./StreamCopies";

export type SubscriptionHub = {
  connect: (actor: Actor, deliver: (message: ServerMessage) => void) => Connection;
  refresh: (added: readonly StoredEvent[]) => void;
};

const kindOf = (stream: string): string => stream.slice(0, stream.indexOf(":"));
const idOf = (stream: string): string => stream.slice(stream.indexOf(":") + 1);

const answerKind = (query: DiscoveryQuery): string => {
  if (query.kind === "workspacesOf") return "access";
  return query.kind === "referentsOf" ? "referent" : "link";
};

type Subscription = { delivered: number; caughtUp: boolean; queue: Promise<void> };
type Watch = { query: DiscoveryQuery; last: string | undefined; queue: Promise<void> };

export const createSubscriptionHub = (p: {
  copies: StreamCopies;
  canRead: (actor: Actor, target: Target) => Promise<boolean>;
}): SubscriptionHub => {
  const discovery = createDiscoveryIndex();
  const pieceTexts = new Map<string, string>();
  const refreshes = new Set<(events: readonly StoredEvent[]) => void>();

  const readable = (actor: Actor, stream: string) => p.canRead(actor, { kind: kindOf(stream), id: idOf(stream) });

  const refreshAll = (events: readonly StoredEvent[]) => {
    for (const event of events) {
      discovery.apply(event);
      if (event.kind === "textWritten") {
        const piece = (event.payload as { piece: { id: string; text: string } }).piece;
        pieceTexts.set(piece.id, piece.text);
      }
    }
    for (const refresh of refreshes) refresh(events);
  };

  const accessOf = (id: string): string | undefined =>
    (p.copies.state({ kind: "assignment", id }) as AssignmentState | undefined)?.access;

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
        if (subscriptions.get(stream) !== subscription) return;
        const events = p.copies.read(stream, subscription.delivered);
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

    const answer = (id: string, watch: Watch) => {
      watch.queue = watch.queue.then(async () => {
        if (watches.get(id) !== watch) return;
        const kind = answerKind(watch.query);
        const allowed = watch.query.kind !== "workspacesOf" || await p.canRead(actor, { kind: watch.query.kind, id: watch.query.user });
        const found = allowed ? discovery.answer(watch.query) : [];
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
        const access = accesses.size === 0 ? undefined : accessOf(id);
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

  return { connect, refresh: refreshAll };
};
