import { Replica } from "@/client/Replica";
import { aggregates } from "@/domain/aggregates";
import type { PieceId } from "@/domain/id";
import type { Piece } from "@/domain/text/Piece";
import { Actor } from "@/shared/core/es/Actor";
import { Command, streamOf, type AnyCommand, type Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import type { LocalServer } from "./LocalServer";

/** A command the server rejected, kept to show why. */
export type Rejection = { command: AnyCommand; error: unknown };

/**
 * One client of the server: a replica per stream, the piece text it knows, and the connection.
 *
 * - Every command is predicted at once and queued; the queue is sent one command at a time, in order.
 * - Offline, the queue only grows and server events wait; both flow again when the client goes online.
 * - `latency` delays each command and each delivery of events, one way, to imitate the network.
 */
export type ClientSession = {
  name: string;
  /** The displayed state of `target`: confirmed plus predicted. `undefined` until the aggregate exists. */
  view: (target: Target) => unknown;
  /** The IDs of the aggregates of `kind` this client knows of, confirmed or pending. */
  ids: (kind: string) => string[];
  pieceText: (id: PieceId) => string | undefined;
  /** Predicts and queues a command; `payload` follows the command `kind` of the aggregate of `target`. */
  submit: (target: Target, kind: string, payload: unknown) => void;
  pendingCount: () => number;
  rejections: () => readonly Rejection[];
  online: () => boolean;
  setOnline: (online: boolean) => void;
  latency: () => number;
  setLatency: (ms: number) => void;
  /** Calls `listener` after every change of what this client shows. Returns the function that stops it. */
  subscribe: (listener: () => void) => () => void;
  disconnect: () => void;
};

const kindOf = (stream: string): string => stream.slice(0, stream.indexOf(":"));
const idOf = (stream: string): string => stream.slice(stream.indexOf(":") + 1);

const aggregateOf = (stream: string) => {
  const aggregate = aggregates[kindOf(stream)];
  if (!aggregate) throw new Error(`Unknown aggregate of stream ${stream}`);
  return aggregate;
};

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Connects a new client to `server`, as the user `name`; it reads every stored event first, then follows new ones.
 */
export const connectClient = (server: LocalServer, name: string, options: { latency?: number } = {}): ClientSession => {
  const actor = Actor.user(name);
  const replicas = new Map<string, Replica>();
  const pieces = new Map<PieceId, string>();
  const outbox: { target: Target; command: AnyCommand }[] = [];
  const inbox: StoredEvent[] = [];
  const rejections: Rejection[] = [];
  const listeners = new Set<() => void>();
  let online = true;
  let latency = options.latency ?? 300;
  let sending = false;

  const changed = () => {
    for (const listener of listeners) listener();
  };

  const notePiece = (piece: Piece) => {
    if (!pieces.has(piece.id)) pieces.set(piece.id, piece.text);
  };

  const receive = (events: readonly StoredEvent[]) => {
    const byStream = new Map<string, StoredEvent[]>();
    for (const event of events) byStream.set(event.stream, [...(byStream.get(event.stream) ?? []), event]);
    for (const [stream, own] of byStream) {
      for (const event of own) if (event.kind === "textWritten") notePiece((event.payload as { piece: Piece }).piece);
      replicas.set(stream, Replica.receive(aggregateOf(stream), replicas.get(stream) ?? Replica.empty, own));
    }
    changed();
  };

  const deliverInbox = () => {
    if (!online || inbox.length === 0) return;
    receive(inbox.splice(0));
  };

  const pump = async () => {
    if (sending) return;
    sending = true;
    try {
      while (online && outbox.length > 0) {
        const next = outbox[0]!;
        await wait(latency);
        const result = await server.dispatch(next.target, next.command, actor);
        // The answer travels back as well, so a rejection is known one more latency later.
        await wait(latency);
        outbox.shift();
        if (!result.ok) {
          const stream = streamOf(next.target);
          replicas.set(stream, Replica.reject(replicas.get(stream) ?? Replica.empty, next.command.metadata.id));
          rejections.push({ command: next.command, error: result.error });
          changed();
        }
      }
    } finally {
      sending = false;
    }
  };

  // Events in transit, in the order the server stored them. Each waits until its due time, and never overtakes an
  // earlier one, even when the latency is lowered meanwhile.
  const transit: { due: number; events: readonly StoredEvent[] }[] = [];
  let transitTimer: ReturnType<typeof setTimeout> | undefined;
  const arrive = () => {
    transitTimer = undefined;
    while (transit.length > 0 && transit[0]!.due <= Date.now()) inbox.push(...transit.shift()!.events);
    deliverInbox();
    if (transit.length > 0) transitTimer = setTimeout(arrive, transit[0]!.due - Date.now());
  };

  const stopFollowing = server.follow((events) => {
    if (events.length === 0) return;
    transit.push({ due: Date.now() + latency, events });
    transitTimer ??= setTimeout(arrive, latency);
  });

  return {
    name,
    view: (target) => {
      const stream = streamOf(target);
      const replica = replicas.get(stream);
      return replica ? Replica.view(aggregateOf(stream), replica) : undefined;
    },
    ids: (kind) => [...replicas.keys()].filter((stream) => kindOf(stream) === kind).map(idOf),
    pieceText: (id) => pieces.get(id),
    submit: (target, kind, payload) => {
      const command = Command.create(kind, payload);
      if (kind === "writeText") notePiece((payload as { piece: Piece }).piece);
      const stream = streamOf(target);
      replicas.set(stream, Replica.submit(replicas.get(stream) ?? Replica.empty, command));
      outbox.push({ target, command });
      changed();
      void pump();
    },
    pendingCount: () => [...replicas.values()].reduce((count, replica) => count + replica.pending.length, 0),
    rejections: () => rejections,
    online: () => online,
    setOnline: (next) => {
      online = next;
      changed();
      deliverInbox();
      void pump();
    },
    latency: () => latency,
    setLatency: (ms) => {
      latency = ms;
      changed();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    disconnect: () => {
      stopFollowing();
      clearTimeout(transitTimer);
      listeners.clear();
    },
  };
};
