import { Layers, type Origin } from "@/shared/core/app/client/Layers";
import { Replica, type Layer, type LayerSource } from "@/shared/core/app/client/Replica";
import { aggregates } from "@/core/app/common/aggregates";
import type { PieceId } from "@/core/domain/id";
import type { DiscoveryQuery } from "@/core/domain/readModel/DiscoveryIndex";
import { LocalAnswers, type Held } from "@/core/app/client/LocalAnswers";
import type { Piece } from "@/core/domain/model/Piece";
import type { Actor } from "@/shared/core/es/Actor";
import { Command, streamOf, type AnyCommand, type Target } from "@/shared/core/es/runtime/Command";

import type { ServerMessage } from "@/core/app/common/Connection";
import type { Topic } from "@/core/app/common/Topic";

import type { Server } from "./Server";

/**
 * A command the server rejected, kept to show why and to be sent again or discarded. `id` is the command's ID, and
 * `flow` the flow it was sent in, if any.
 */
export type Rejection = { id: string; target: Target; command: AnyCommand; error: unknown; flow?: string };

/**
 * Where an operation, a command or a flow, stands: on its way while one of its commands is, `rejected` while one is,
 * with the rejection that tells why, and `done` otherwise, once accepted or discarded.
 */
export type OperationStatus = { kind: "pending" } | { kind: "rejected"; rejection: Rejection } | { kind: "done" };

/**
 * The lookups of `session` through every layer, the rejected commands included, for what is only shown, such as the
 * label of a rejected referent.
 */
export const shownThrough = (session: ClientSession) => ({
  view: (target: Target) => session.read(target)?.value,
  pieceText: session.pieceText,
});

/** A state read through every layer of its replica, and where it comes from. */
export type Read = { value: unknown; origin: Origin };

/** One command of a flow: its target, its kind and its payload. */
export type FlowStep = { target: Target; kind: string; payload: unknown };

/**
 * One client of the server: a replica per stream, the piece text it knows, and the connection.
 *
 * - The client reads only the streams it retains: a stream is subscribed while something retains it, while it has
 *   pending commands, and for `grace` milliseconds after both end. The replica is kept after unsubscribing, so
 *   subscribing again resumes after its revision. What it holds is read as `cache` until the server has caught it up
 *   again, and as `fresh` from then on.
 * - IDs that no stream leads to come from watched queries, retained the same way. The last answer of a query is kept
 *   after its watch stops, the same way.
 * - When the server says a stream is no longer readable, its replica, its pending commands, and the text of the pieces
 *   only it brought are dropped. It stays subscribed while retained, so it comes back if access returns.
 * - Every command is predicted at once and queued; the queue is sent one command at a time, in order.
 * - Offline, commands and subscription requests wait, and so do server messages; all flow again when the client goes
 *   online.
 * - `latency` delays each request and each delivery, one way, to imitate the network. It is 0 ms unless given.
 */
export type ClientSession = {
  /** The signed-in user's name, or `undefined` when the client is not signed in. */
  name: string | undefined;
  /** Who the server takes this client for: the signed-in user, or the guest of its token. */
  actor: Actor;
  /** The displayed state of `target`: confirmed plus predicted. `undefined` until its events arrive. */
  view: (target: Target) => unknown;
  /** The state of `target` that the server confirmed, without the pending commands. */
  confirmed: (target: Target) => unknown;
  /**
   * The state of `target` with every layer, the rejected commands included, and where it comes from: the first layer
   * it exists in. For what is only shown; a command is built on `view`. `undefined` while no layer has a state.
   */
  read: (target: Target) => Read | undefined;
  /** The layers of `target`'s replica, to tell where each part of its state comes from. */
  layers: (target: Target) => readonly Layer[];
  /** Where what the layer `source` of `target` brought comes from. */
  originOf: (target: Target, source: LayerSource | undefined) => Origin;
  pieceText: (id: PieceId) => string | undefined;
  /** Reads `target` until the returned function is called. Each call counts once. */
  retain: (target: Target) => () => void;
  /** Watches `query` until the returned function is called. Each call counts once. */
  watch: (query: DiscoveryQuery) => () => void;
  /**
   * The IDs that answer `query`: the server's last answer, then the IDs of the streams only the client's own commands
   * bring, pending or rejected, that answer it. The last answer is kept after the watch stops, and shows while the
   * query is watched again until the server answers anew. `undefined` until the server's first answer arrives, unless
   * `query` asks about a stream only those commands bring (see `LocalAnswers.of`).
   */
  answer: (query: DiscoveryQuery) => readonly string[] | undefined;
  /**
   * Where the answer of `query` comes from: `fresh` once the server has answered its watch, or when only the client's
   * own streams answer it; `cache` while it is the answer kept from an earlier watch. `undefined` while there is none.
   */
  answerOrigin: (query: DiscoveryQuery) => { kind: "fresh" | "cache" } | undefined;
  /** The streams this client is subscribed to now. */
  subscribed: () => readonly string[];
  /**
   * Predicts and queues a command; `payload` follows the command `kind` of the aggregate of `target`. Returns the
   * command's ID.
   */
  submit: (target: Target, kind: string, payload: unknown) => string;
  /**
   * Submits `steps` in order as one flow, such as the commands of one annotation: they share a correlation ID, and a
   * rejection of one of them is sent again or discarded with the other rejected commands of the flow. Returns the flow.
   */
  submitFlow: (steps: readonly FlowStep[]) => string;
  pendingCount: () => number;
  rejections: () => readonly Rejection[];
  /**
   * Submits the rejected command `id` again, as a new command with the same kind and payload, and drops the rejection;
   * with it, every other rejected command of its flow, in the order they were sent.
   */
  resend: (id: string) => void;
  /** Drops the rejection of command `id`, and those of the other rejected commands of its flow. */
  discard: (id: string) => void;
  /**
   * The rejection that tells why command `id` was rejected: the first rejection of its flow, such as the creation of
   * the referent a rejected link links to, or its own when it was sent alone. `undefined` when it is not rejected.
   */
  rejectionOf: (id: string) => Rejection | undefined;
  /**
   * Where the operation `id` stands: a command by its ID, or a flow by the ID `submitFlow` returned. A rejected command
   * sent again is a new command with a new ID, but stays in its flow, so an operation to follow through its resending
   * is sent as a flow, even of one command.
   */
  statusOf: (id: string) => OperationStatus;
  /**
   * Calls `listener` with each command the server rejects, once, as the rejection arrives, so that it can be told,
   * such as in a toast. Returns the function that stops it.
   */
  onRejected: (listener: (rejection: Rejection) => void) => () => void;
  /**
   * The topics, streams and answers of queries, that keep failing to be read, so what shows of them may be missing or
   * old, without those dismissed. They are read again until that succeeds, which takes them out.
   */
  failedReads: () => ReadonlySet<Topic>;
  /** Reads the failing topics again now. None counts as failing until that fails too. */
  retryReads: () => void;
  /** Leaves `topics` out of `failedReads` until they were read, or are retried. */
  dismissReads: (topics: Iterable<Topic>) => void;
  online: () => boolean;
  setOnline: (online: boolean) => void;
  latency: () => number;
  setLatency: (ms: number) => void;
  /** Calls `listener` after every change of what this client shows. Returns the function that stops it. */
  subscribe: (listener: () => void) => () => void;
  disconnect: () => void;
};

const kindOf = (stream: string): string => stream.slice(0, stream.indexOf(":"));

const aggregateOf = (stream: string) => {
  const aggregate = aggregates[kindOf(stream)];
  if (!aggregate) throw new Error(`Unknown aggregate of stream ${stream}`);
  return aggregate;
};

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** How long a released stream or query stays subscribed, by default. */
export const defaultGrace = 3000;

/** `current`: whether the server has answered this watch, so the kept answer of its query is the server's now. */
type WatchEntry = { id: string; query: DiscoveryQuery; count: number; current: boolean };

/**
 * Connects a new client to `server` as `actor`, a user, or a guest that `signInAsGuest` gave. It reads nothing until
 * something retains a stream or watches a query.
 */
export const connectClient = (
  server: Server,
  actor: Actor,
  options: { latency?: number; grace?: number } = {},
): ClientSession => {
  const grace = options.grace ?? defaultGrace;
  const replicas = new Map<string, Replica>();
  const pieces = new Map<PieceId, string>();
  const outbox: { target: Target; command: AnyCommand }[] = [];
  const inbox: ServerMessage[] = [];
  // The accepted commands whose events have not arrived, by ID, with the revision of the last.
  const accepted = new Map<string, { stream: string; revision: number }>();
  let rejections: readonly Rejection[] = [];
  const listeners = new Set<() => void>();
  const rejectionListeners = new Set<(rejection: Rejection) => void>();
  let online = true;
  let latency = options.latency ?? 0;
  let sending = false;

  const retained = new Map<string, number>();
  const subscribed = new Set<string>();
  const lingering = new Map<string, ReturnType<typeof setTimeout>>();
  const watches = new Map<string, WatchEntry>();
  // The last answer of each query, kept after its watch stops, so it shows at once when watched again.
  const answers = new Map<string, readonly string[]>();
  // The subscribed streams the server has caught the client up with since it subscribed.
  const caughtUp = new Set<string>();
  const watchesById = new Map<string, WatchEntry>();
  let nextWatch = 0;

  const changed = () => {
    for (const listener of listeners) listener();
  };

  /**
   * Tells the listeners once the current task is done. Retaining and releasing run in the effects of the components
   * that show a stream, which must not write the signals they read.
   */
  let noticeQueued = false;
  const changedSoon = () => {
    if (noticeQueued) return;
    noticeQueued = true;
    queueMicrotask(() => {
      noticeQueued = false;
      changed();
    });
  };

  // The streams each piece's text came from, so that forgetting a stream drops the text only it brought.
  const pieceSources = new Map<PieceId, Set<string>>();
  const notePiece = (id: PieceId, text: string, stream: string) => {
    if (!pieces.has(id)) pieces.set(id, text);
    const sources = pieceSources.get(id) ?? new Set<string>();
    sources.add(stream);
    pieceSources.set(id, sources);
  };

  /** Drops what the client holds of `stream`, which it may no longer read. */
  const forget = (stream: string) => {
    replicas.delete(stream);
    caughtUp.delete(stream);
    for (const [id, sources] of pieceSources) {
      if (!sources.delete(stream) || sources.size > 0) continue;
      pieceSources.delete(id);
      pieces.delete(id);
    }
  };

  // Requests other than commands, sent in order, each after the latency, and held while offline.
  const requests: (() => void)[] = [];
  let requesting = false;
  const request = (send: () => void) => {
    requests.push(send);
    void pumpRequests();
  };
  const pumpRequests = async () => {
    if (requesting) return;
    requesting = true;
    try {
      while (online && requests.length > 0) {
        await wait(latency);
        if (!online) break;
        requests.shift()!();
      }
    } finally {
      requesting = false;
    }
  };

  /** Subscribes to `stream` or unsubscribes from it, as whether it is wanted now says, and tells the listeners. */
  const sync = (stream: string) => {
    const wanted = (retained.get(stream) ?? 0) > 0
      || (replicas.get(stream)?.pending.length ?? 0) > 0
      || lingering.has(stream);
    if (wanted && !subscribed.has(stream)) {
      subscribed.add(stream);
      caughtUp.delete(stream);
      // The revision is read when the request leaves, so events that arrived meanwhile are not asked for again.
      request(() => connection.subscribe([{ stream, after: replicas.get(stream)?.revision ?? 0 }]));
      changedSoon();
    } else if (!wanted && subscribed.has(stream)) {
      subscribed.delete(stream);
      caughtUp.delete(stream);
      request(() => connection.unsubscribe([stream]));
      changedSoon();
    }
  };

  /** Keeps `stream` subscribed for the grace period, once nothing else wants it. */
  const linger = (stream: string) => {
    clearTimeout(lingering.get(stream));
    if (grace === 0) {
      lingering.delete(stream);
      sync(stream);
      return;
    }
    lingering.set(stream, setTimeout(() => {
      lingering.delete(stream);
      sync(stream);
    }, grace));
  };

  /** After the pending commands of `stream` change: lets it go once nothing retains it and nothing is pending. */
  const settledPending = (stream: string) => {
    if ((retained.get(stream) ?? 0) === 0 && (replicas.get(stream)?.pending.length ?? 0) === 0 && subscribed.has(stream)) {
      linger(stream);
    }
  };

  /** Drops the accepted commands of `stream` that its confirmed state holds: a state names only the latest of them. */
  const confirmAccepted = (stream: string) => {
    for (const [id, command] of accepted) {
      const replica = replicas.get(stream);
      if (command.stream !== stream || !replica || replica.revision < command.revision) continue;
      replicas.set(stream, Replica.confirm(replica, id));
      accepted.delete(id);
    }
  };

  const receive = (messages: readonly ServerMessage[]) => {
    for (const message of messages) {
      if (message.kind === "answer") {
        const entry = watchesById.get(message.watch);
        if (entry) {
          answers.set(keyOf(entry.query), message.ids);
          entry.current = true;
        }
        continue;
      }
      const { stream } = message;
      if (message.kind === "forget") {
        forget(stream);
        continue;
      }
      for (const [id, text] of Object.entries(message.pieces)) notePiece(id as PieceId, text, stream);
      const replica = replicas.get(stream) ?? Replica.empty;
      if (message.kind === "state") {
        replicas.set(stream, Replica.adopt(replica, message));
      } else {
        for (const event of message.events) {
          if (event.kind !== "textWritten") continue;
          const { piece } = event.payload as { piece: Piece };
          notePiece(piece.id, piece.text, stream);
        }
        replicas.set(stream, Replica.receive(aggregateOf(stream), replica, message.events));
      }
      confirmAccepted(stream);
      if (subscribed.has(stream)) caughtUp.add(stream);
      settledPending(stream);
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
        // The command is no longer pending, which a view of the pending commands shows.
        const stream = streamOf(next.target);
        if (result.ok) {
          accepted.set(next.command.metadata.id, { stream, revision: result.events.at(-1)?.revision ?? 0 });
          confirmAccepted(stream);
          settledPending(stream);
          changed();
        }
        if (!result.ok) {
          replicas.set(stream, Replica.reject(replicas.get(stream) ?? Replica.empty, next.command.metadata.id));
          const flow = next.command.metadata.correlationId;
          const rejection = { id: next.command.metadata.id, target: next.target, command: next.command, error: result.error };
          const recorded: Rejection = flow === undefined ? rejection : { ...rejection, flow };
          rejections = [...rejections, recorded];
          settledPending(stream);
          changed();
          for (const listener of rejectionListeners) listener(recorded);
        }
      }
    } finally {
      sending = false;
    }
  };

  // Messages in transit, in the order the server sent them. Each waits until its due time, and never overtakes an
  // earlier one, even when the latency is lowered meanwhile.
  const transit: { due: number; message: ServerMessage }[] = [];
  let transitTimer: ReturnType<typeof setTimeout> | undefined;
  const arrive = () => {
    transitTimer = undefined;
    while (transit.length > 0 && transit[0]!.due <= Date.now()) inbox.push(transit.shift()!.message);
    deliverInbox();
    if (transit.length > 0) transitTimer = setTimeout(arrive, transit[0]!.due - Date.now());
  };

  let failing: ReadonlySet<Topic> = new Set();
  let dismissed: ReadonlySet<Topic> = new Set();
  // The same set between changes.
  let failedReads: ReadonlySet<Topic> = failing;
  const setFailing = (next: ReadonlySet<Topic>, nextDismissed: ReadonlySet<Topic>) => {
    failing = next;
    dismissed = new Set([...nextDismissed].filter((topic) => next.has(topic)));
    failedReads = new Set([...next].filter((topic) => !dismissed.has(topic)));
    changedSoon();
  };

  const connection = server.connect(actor, (message) => {
    transit.push({ due: Date.now() + latency, message });
    transitTimer ??= setTimeout(arrive, latency);
  }, (topics) => setFailing(topics, dismissed));

  const keyOf = (query: DiscoveryQuery) => JSON.stringify(query);

  const layersOf = (target: Target): Layer[] => {
    const stream = streamOf(target);
    const replica = replicas.get(stream);
    return replica ? Replica.layers(aggregateOf(stream), replica) : [];
  };

  const readOf = (target: Target): Read | undefined => {
    const layers = layersOf(target);
    const found = Layers.originOf(layers);
    if (!found) return undefined;
    return { value: layers.at(-1)!.state, origin: Layers.originFrom(found.source, caughtUp.has(streamOf(target))) };
  };

  /** The streams the server has confirmed nothing of, which only the client's own commands bring, as it reads them. */
  const own = (): Held[] =>
    [...replicas].flatMap(([stream, replica]) => {
      if (replica.confirmed !== undefined) return [];
      const target = { kind: kindOf(stream), id: stream.slice(stream.indexOf(":") + 1) };
      const read = readOf(target);
      return read ? [{ target, state: read.value }] : [];
    });

  /** Drops the rejection `id` and the other rejections of its flow, from the list and from their replicas. */
  const drop = (id: string): Rejection[] => {
    const group = flowOf(id);
    rejections = rejections.filter((rejection) => !group.includes(rejection));
    for (const rejection of group) {
      const stream = streamOf(rejection.target);
      const replica = replicas.get(stream);
      if (replica) replicas.set(stream, Replica.discard(replica, rejection.id));
    }
    return group;
  };

  /** The rejection `id` with the other rejections of its flow, in the order they were sent. */
  const flowOf = (id: string): Rejection[] => {
    const found = rejections.find((rejection) => rejection.id === id);
    if (!found) return [];
    return found.flow === undefined ? [found] : rejections.filter((rejection) => rejection.flow === found.flow);
  };

  const submit = (target: Target, kind: string, payload: unknown, flow?: string) => {
    const command = Command.create(kind, payload, flow === undefined ? {} : { correlationId: flow });
    const stream = streamOf(target);
    if (kind === "writeText") {
      const { piece } = payload as { piece: Piece };
      notePiece(piece.id, piece.text, stream);
    }
    replicas.set(stream, Replica.submit(replicas.get(stream) ?? Replica.empty, command));
    sync(stream);
    outbox.push({ target, command });
    changed();
    void pump();
    return command.metadata.id;
  };

  const statusOf = (id: string): OperationStatus => {
    const rejection = rejections.find((it) => it.id === id || it.flow === id);
    if (rejection) return { kind: "rejected", rejection: flowOf(rejection.id)[0] ?? rejection };
    const pending = outbox.some(({ command }) => command.metadata.id === id || command.metadata.correlationId === id);
    return pending ? { kind: "pending" } : { kind: "done" };
  };

  return {
    name: actor.kind === "user" ? actor.id : undefined,
    actor,
    view: (target) => {
      const stream = streamOf(target);
      const replica = replicas.get(stream);
      return replica ? Replica.view(aggregateOf(stream), replica) : undefined;
    },
    confirmed: (target) => replicas.get(streamOf(target))?.confirmed,
    read: (target) => readOf(target),
    layers: (target) => layersOf(target),
    originOf: (target, source) => Layers.originFrom(source, caughtUp.has(streamOf(target))),
    pieceText: (id) => pieces.get(id),
    retain: (target) => {
      const stream = streamOf(target);
      retained.set(stream, (retained.get(stream) ?? 0) + 1);
      clearTimeout(lingering.get(stream));
      lingering.delete(stream);
      sync(stream);
      let released = false;
      return () => {
        if (released) return;
        released = true;
        const count = (retained.get(stream) ?? 1) - 1;
        if (count > 0) {
          retained.set(stream, count);
          return;
        }
        retained.delete(stream);
        if ((replicas.get(stream)?.pending.length ?? 0) === 0) linger(stream);
      };
    },
    watch: (query) => {
      const key = keyOf(query);
      let entry = watches.get(key);
      if (entry) {
        entry.count += 1;
        clearTimeout(lingering.get(`watch:${entry.id}`));
        lingering.delete(`watch:${entry.id}`);
      } else {
        const created: WatchEntry = { id: `w${nextWatch++}`, query, count: 1, current: false };
        entry = created;
        watches.set(key, created);
        watchesById.set(created.id, created);
        request(() => connection.watch(created.id, query));
      }
      const watched = entry;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        watched.count -= 1;
        if (watched.count > 0) return;
        const stop = () => {
          lingering.delete(`watch:${watched.id}`);
          if (watched.count > 0) return;
          watches.delete(key);
          watchesById.delete(watched.id);
          request(() => connection.unwatch(watched.id));
        };
        if (grace === 0) stop();
        else lingering.set(`watch:${watched.id}`, setTimeout(stop, grace));
      };
    },
    answer: (query) => {
      return LocalAnswers.of(query, answers.get(keyOf(query)), own(), (target) => readOf(target)?.value);
    },
    answerOrigin: (query) => {
      const key = keyOf(query);
      if (!answers.has(key)) return LocalAnswers.of(query, undefined, own(), () => undefined) ? { kind: "fresh" } : undefined;
      return { kind: watches.get(key)?.current ? "fresh" : "cache" };
    },
    subscribed: () => [...subscribed],
    submit: (target, kind, payload) => submit(target, kind, payload),
    submitFlow: (steps) => {
      const flow = crypto.randomUUID();
      for (const step of steps) submit(step.target, step.kind, step.payload, flow);
      return flow;
    },
    resend: (id) => {
      const group = drop(id);
      for (const rejection of group) submit(rejection.target, rejection.command.kind, rejection.command.payload, rejection.flow);
      if (group.length > 0) changed();
    },
    discard: (id) => {
      if (drop(id).length > 0) changed();
    },
    rejectionOf: (id) => flowOf(id)[0],
    statusOf,
    onRejected: (listener) => {
      rejectionListeners.add(listener);
      return () => rejectionListeners.delete(listener);
    },
    failedReads: () => failedReads,
    retryReads: () => {
      setFailing(failing, new Set());
      connection.retry?.();
    },
    dismissReads: (topics) => setFailing(failing, new Set([...dismissed, ...topics])),
    pendingCount: () => [...replicas.values()].reduce((count, replica) => count + replica.pending.length, 0),
    rejections: () => rejections,
    online: () => online,
    setOnline: (next) => {
      online = next;
      changed();
      deliverInbox();
      void pump();
      void pumpRequests();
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
      connection.close();
      clearTimeout(transitTimer);
      for (const timer of lingering.values()) clearTimeout(timer);
      listeners.clear();
      rejectionListeners.clear();
    },
  };
};
