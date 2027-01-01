import { Layers, type Origin } from "@/shared/core/app/client/Layers";
import { Replica, type Layer, type LayerSource } from "@/shared/core/app/client/Replica";
import { aggregates } from "@/core/app/common/aggregates";
import type { PieceId } from "@/core/domain/id";
import type { DiscoveryQuery } from "@/core/domain/readModel/DiscoveryIndex";
import type { HistoryPage } from "@/core/domain/readModel/History";
import type { PastBody } from "@/core/domain/readModel/PastBody";
import { LocalAnswers, type Held } from "@/core/app/client/LocalAnswers";
import type { Piece } from "@/core/domain/model/Piece";
import type { Actor } from "@/shared/core/es/Actor";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";
import { Command, streamOf, targetOf, type AnyCommand, type Target } from "@/shared/core/es/runtime/Command";

import type { HistoryRequest } from "@/core/app/common/HistoryRequest";
import type { PastBodyRequest } from "@/core/app/common/PastBodyRequest";
import type { ServerMessage } from "@/core/app/common/Connection";
import type { Topic } from "@/core/app/common/Topic";

import { onNextFrame } from "@/web/fn/onNextFrame";

import type { Server } from "./Server";

/** `id` is that of the command, and `flow` that of the flow it was sent in, if any. */
export type Rejection = { id: string; target: Target; command: AnyCommand; error: unknown; flow?: string };

export type OperationStatus = { kind: "held" } | { kind: "pending" } | { kind: "rejected"; rejection: Rejection } | { kind: "done" };

/** For what is only shown, such as the label of a rejected referent. */
export const shownThrough = (session: ClientSession) => ({
  view: (target: Target) => session.read(target)?.value,
  pieceText: session.pieceText,
});

export type Read = { value: unknown; origin: Origin };

/** What came of a stream from the server. `events` is empty when the state came in place of them, up to `revision`. */
export type Arrival = { stream: string; revision: number; events: readonly StoredEvent[] };

/** A part of what a client shows: a stream by its name, or one of those below. */
export type Part = string;

export const Part = {
  answer: (query: DiscoveryQuery): Part => `answer/${JSON.stringify(query)}`,
  /** Whether the text of the piece is known, as a text never changes. */
  piece: (id: PieceId): Part => `piece/${id}`,
  /** The streams that the server has confirmed nothing of. */
  own: "own",
  subscribed: "subscribed",
  /** What is pending, rejected or failing, and the settings of the connection. */
  status: "status",
} as const;

export type FlowStep = { target: Target; kind: string; payload: unknown };

/**
 * - A stream is subscribed while something retains it, while it has pending commands, and for `grace` milliseconds
 *   after both end. Its replica is kept from then on, so that subscribing again resumes after its revision. Queries are
 *   watched, and their answers kept, the same way.
 * - A stream that the server says is no longer readable stays subscribed while it is retained, so that it comes back if
 *   access returns.
 * - Commands are sent one at a time, in order.
 * - Offline, commands, subscription requests and server messages wait until the client goes online.
 * - `latency` delays each request and each delivery, one way, to imitate the network.
 */
export type ClientSession = {
  /** `undefined` when the client is not signed in. */
  name: string | undefined;
  actor: Actor;
  /** `undefined` until its events arrive. */
  view: (target: Target) => unknown;
  /** Whether `view` tells what there is of it, so that `undefined` means that there is nothing. */
  known: (target: Target) => boolean;
  /** Without the pending commands. */
  confirmed: (target: Target) => unknown;
  /** For what is only shown, as a command is built on `view`. `undefined` while no layer has a state. */
  read: (target: Target) => Read | undefined;
  layers: (target: Target) => readonly Layer[];
  /** Of what the layer `source` of `target` brought. */
  originOf: (target: Target, source: LayerSource | undefined) => Origin;
  pieceText: (id: PieceId) => string | undefined;
  /** Until the returned function is called. Each call counts once. */
  retain: (target: Target) => () => void;
  /** Until the returned function is called. Each call counts once. */
  watch: (query: DiscoveryQuery) => () => void;
  /**
   * The server's last answer, then the local answer. `undefined` until the server's first answer arrives, unless
   * `query` asks about a stream that only the client's own commands bring (see `LocalAnswers.of`).
   */
  answer: (query: DiscoveryQuery) => readonly string[] | undefined;
  /** `fresh` also when only the client's own streams answer `query`. `undefined` while there is no answer. */
  answerOrigin: (query: DiscoveryQuery) => { kind: "fresh" | "cache" } | undefined;
  subscribed: () => readonly string[];
  /** Returns the ID of the command. */
  submit: (target: Target, kind: string, payload: unknown) => string;
  /**
   * In order. Returns the ID of the flow. `reverts` is the flow that it takes back: once a command of that one was
   * rejected, a rejection of this one is told nowhere, as it only follows from it.
   */
  submitFlow: (steps: readonly FlowStep[], options?: { reverts?: string }) => string;
  /**
   * As `submitFlow`, but the flow is only predicted until `send`, or until anything else is submitted or held, which
   * sends it first.
   */
  hold: (steps: readonly FlowStep[]) => string;
  /** Does nothing unless the flow is held. */
  send: (flow: string) => void;
  /** As if the flow had never been held. Does nothing unless it is. */
  drop: (flow: string) => void;
  pendingCount: () => number;
  rejections: () => readonly Rejection[];
  /** As a new command, with every other rejected command of its flow, in the order they were sent. */
  resend: (id: string) => void;
  /** With the rejections of the other commands of its flow. */
  discard: (id: string) => void;
  /**
   * The first rejection of its flow, which tells why the others followed, such as the creation of the referent that a
   * rejected link links to. `undefined` when the command is not rejected.
   */
  rejectionOf: (id: string) => Rejection | undefined;
  /**
   * `id` is that of a command or of a flow. A rejected command sent again has a new ID but stays in its flow, so an
   * operation to follow through its resending is to be sent as a flow, even of one command.
   */
  statusOf: (id: string) => OperationStatus;
  /** Once for each command, as its rejection arrives. */
  onRejected: (listener: (rejection: Rejection) => void) => () => void;
  /**
   * What shows of these may be missing or old. They are read again until that succeeds, which takes them out. Those
   * dismissed are left out.
   */
  failedReads: () => ReadonlySet<Topic>;
  /** Reads the failing topics again now. None counts as failing until that fails too. */
  retryReads: () => void;
  /** Until `topics` were read, or are retried. */
  dismissReads: (topics: Iterable<Topic>) => void;
  /** From the server each time, and kept nowhere. Rejects when it cannot be read now, such as offline. */
  history: (request: HistoryRequest) => Promise<HistoryPage | undefined>;
  /** As `history`. */
  pastBody: (request: PastBodyRequest) => Promise<PastBody | undefined>;
  online: () => boolean;
  setOnline: (online: boolean) => void;
  latency: () => number;
  setLatency: (ms: number) => void;
  /** Of the streams that are subscribed. */
  onArrival: (listener: (arrival: Arrival) => void) => () => void;
  /**
   * After what this client shows changed: at once after what its user does, and on the next frame after what arrives, so
   * that a burst is told once.
   */
  subscribe: (listener: (changed: ReadonlySet<Part>) => void) => () => void;
  disconnect: () => void;
};

const aggregateOf = (stream: string) => {
  const aggregate = aggregates[targetOf(stream).kind];
  if (!aggregate) throw new Error(`Unknown aggregate of stream ${stream}`);
  return aggregate;
};

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** In milliseconds. */
export const defaultGrace = 3000;

/** `current`: whether the server has answered this watch, rather than an earlier one of the same query. */
type WatchEntry = { id: string; query: DiscoveryQuery; count: number; current: boolean };

type Outgoing = { target: Target; command: AnyCommand };

export const connectClient = (
  server: Server,
  actor: Actor,
  options: { latency?: number; grace?: number } = {},
): ClientSession => {
  const grace = options.grace ?? defaultGrace;
  const replicas = new Map<string, Replica>();
  const pieces = new Map<PieceId, string>();
  const outbox: Outgoing[] = [];
  let held: { flow: string; commands: readonly Outgoing[] } | undefined;
  const inbox: ServerMessage[] = [];
  // The accepted commands whose events have not arrived, by ID, with the revision of the last.
  const accepted = new Map<string, { stream: string; revision: number }>();
  let rejections: readonly Rejection[] = [];
  // Those a command of which was ever rejected, also once it was discarded or sent again.
  const rejectedFlows = new Set<string>();
  const listeners = new Set<(changed: ReadonlySet<Part>) => void>();
  const arrivalListeners = new Set<(arrival: Arrival) => void>();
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

  // What changed since the listeners were told last.
  let untold = new Set<Part>();
  let stopWaiting: (() => void) | undefined;
  const changed = () => {
    stopWaiting?.();
    stopWaiting = undefined;
    const told = untold;
    untold = new Set();
    for (const listener of listeners) listener(told);
  };

  /**
   * Joined up to the next frame, for what arrives and not for what the user does. It never runs in the current task, as
   * retaining and releasing run in the effects of the components that show a stream, which must not write the signals
   * they read.
   */
  const changedSoon = () => {
    stopWaiting ??= onNextFrame(changed);
  };

  // The streams each piece's text came from, so that forgetting a stream drops the text only it brought.
  const pieceSources = new Map<PieceId, Set<string>>();
  const notePiece = (id: PieceId, text: string, stream: string) => {
    if (!pieces.has(id)) {
      pieces.set(id, text);
      untold.add(Part.piece(id));
    }
    const sources = pieceSources.get(id) ?? new Set<string>();
    sources.add(stream);
    pieceSources.set(id, sources);
  };

  const isOwn = (replica: Replica | undefined) => replica !== undefined && replica.confirmed === undefined;

  const setReplica = (stream: string, replica: Replica | undefined) => {
    const before = replicas.get(stream);
    if (replica) replicas.set(stream, replica);
    else replicas.delete(stream);
    untold.add(stream);
    if (isOwn(before) || isOwn(replica)) untold.add(Part.own);
    if (before?.pending.length !== replica?.pending.length) untold.add(Part.status);
  };

  const forget = (stream: string) => {
    setReplica(stream, undefined);
    caughtUp.delete(stream);
    for (const [id, sources] of pieceSources) {
      if (!sources.delete(stream) || sources.size > 0) continue;
      pieceSources.delete(id);
      pieces.delete(id);
      untold.add(Part.piece(id));
    }
  };

  // Requests other than commands, sent in order, all that wait at once after the latency, and held while offline.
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
        for (const send of requests.splice(0)) send();
      }
    } finally {
      requesting = false;
    }
  };

  const noLongerCaughtUp = (stream: string) => {
    untold.add(Part.subscribed);
    if (caughtUp.delete(stream)) untold.add(stream);
  };

  /** Subscribes or unsubscribes, as whether `stream` is wanted now says. */
  const sync = (stream: string) => {
    const wanted = (retained.get(stream) ?? 0) > 0
      || (replicas.get(stream)?.pending.length ?? 0) > 0
      || lingering.has(stream);
    if (wanted && !subscribed.has(stream)) {
      subscribed.add(stream);
      noLongerCaughtUp(stream);
      // The revision is read when the request leaves, so events that arrived meanwhile are not asked for again.
      request(() => connection.subscribe([{ stream, after: replicas.get(stream)?.revision ?? 0 }]));
      changedSoon();
    } else if (!wanted && subscribed.has(stream)) {
      subscribed.delete(stream);
      noLongerCaughtUp(stream);
      request(() => connection.unsubscribe([stream]));
      changedSoon();
    }
  };

  /** For the grace period, once nothing else wants the stream. */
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

  /** To be called after the pending commands of `stream` change. */
  const settledPending = (stream: string) => {
    if ((retained.get(stream) ?? 0) === 0 && (replicas.get(stream)?.pending.length ?? 0) === 0 && subscribed.has(stream)) {
      linger(stream);
    }
  };

  /** A state names only the latest of the commands that it holds. */
  const confirmAccepted = (stream: string) => {
    for (const [id, command] of accepted) {
      const replica = replicas.get(stream);
      if (command.stream !== stream || !replica || replica.revision < command.revision) continue;
      setReplica(stream, Replica.confirm(replica, id));
      accepted.delete(id);
    }
  };

  const receive = (messages: readonly ServerMessage[]) => {
    const arrivals: Arrival[] = [];
    for (const message of messages) {
      if (message.kind === "answer") {
        const entry = watchesById.get(message.watch);
        if (entry) {
          answers.set(keyOf(entry.query), message.ids);
          entry.current = true;
          untold.add(Part.answer(entry.query));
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
        setReplica(stream, Replica.adopt(replica, message));
      } else {
        for (const event of message.events) {
          if (event.kind !== "textWritten") continue;
          const { piece } = event.payload as { piece: Piece };
          notePiece(piece.id, piece.text, stream);
        }
        setReplica(stream, Replica.receive(aggregateOf(stream), replica, message.events));
      }
      arrivals.push({
        stream,
        revision: message.kind === "state" ? message.revision : message.events.at(-1)?.revision ?? 0,
        events: message.kind === "state" ? [] : message.events,
      });
      confirmAccepted(stream);
      if (subscribed.has(stream)) {
        caughtUp.add(stream);
        untold.add(stream);
      }
      settledPending(stream);
    }
    for (const arrival of arrivals) for (const listener of arrivalListeners) listener(arrival);
    changedSoon();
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
        untold.add(Part.status);
        // The command is no longer pending, which a view of the pending commands shows.
        const stream = streamOf(next.target);
        if (result.ok) {
          accepted.set(next.command.metadata.id, { stream, revision: result.events.at(-1)?.revision ?? 0 });
          confirmAccepted(stream);
          settledPending(stream);
          changedSoon();
        }
        const { correlationId: flow, reverts } = next.command.metadata;
        const follows = !result.ok && reverts !== undefined && rejectedFlows.has(reverts);
        if (!result.ok && flow !== undefined) rejectedFlows.add(flow);
        if (follows) {
          setReplica(stream, Replica.confirm(replicas.get(stream) ?? Replica.empty, next.command.metadata.id));
          settledPending(stream);
          changedSoon();
        }
        if (!result.ok && !follows) {
          setReplica(stream, Replica.reject(replicas.get(stream) ?? Replica.empty, next.command.metadata.id));
          const rejection = { id: next.command.metadata.id, target: next.target, command: next.command, error: result.error };
          const recorded: Rejection = flow === undefined ? rejection : { ...rejection, flow };
          rejections = [...rejections, recorded];
          settledPending(stream);
          changedSoon();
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
    untold.add(Part.status);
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

  /** The streams that the server has confirmed nothing of. */
  const own = (): Held[] =>
    [...replicas].flatMap(([stream, replica]) => {
      if (!isOwn(replica)) return [];
      const target = targetOf(stream);
      const read = readOf(target);
      return read ? [{ target, state: read.value }] : [];
    });

  const dropRejected = (id: string): Rejection[] => {
    const group = flowOf(id);
    rejections = rejections.filter((rejection) => !group.includes(rejection));
    untold.add(Part.status);
    for (const rejection of group) {
      const stream = streamOf(rejection.target);
      const replica = replicas.get(stream);
      if (replica) setReplica(stream, Replica.discard(replica, rejection.id));
    }
    return group;
  };

  /** In the order they were sent. */
  const flowOf = (id: string): Rejection[] => {
    const found = rejections.find((rejection) => rejection.id === id);
    if (!found) return [];
    return found.flow === undefined ? [found] : rejections.filter((rejection) => rejection.flow === found.flow);
  };

  const predict = (target: Target, kind: string, payload: unknown, flow?: string, reverts?: string): Outgoing => {
    const command = Command.create(kind, payload, {
      ...(flow === undefined ? {} : { correlationId: flow }),
      ...(reverts === undefined ? {} : { reverts }),
    });
    const stream = streamOf(target);
    if (kind === "writeText") {
      const { piece } = payload as { piece: Piece };
      notePiece(piece.id, piece.text, stream);
    }
    setReplica(stream, Replica.submit(replicas.get(stream) ?? Replica.empty, command));
    sync(stream);
    return { target, command };
  };

  const enqueue = (commands: readonly Outgoing[]) => {
    outbox.push(...commands);
    untold.add(Part.status);
    changed();
    void pump();
  };

  const sendHeld = () => {
    if (!held) return;
    const { commands } = held;
    held = undefined;
    enqueue(commands);
  };

  const submit = (target: Target, kind: string, payload: unknown, flow?: string, reverts?: string) => {
    sendHeld();
    const outgoing = predict(target, kind, payload, flow, reverts);
    enqueue([outgoing]);
    return outgoing.command.metadata.id;
  };

  const statusOf = (id: string): OperationStatus => {
    if (held?.flow === id) return { kind: "held" };
    const rejection = rejections.find((it) => it.id === id || it.flow === id);
    if (rejection) return { kind: "rejected", rejection: flowOf(rejection.id)[0] ?? rejection };
    const pending = outbox.some(({ command }) => command.metadata.id === id || command.metadata.correlationId === id);
    return pending ? { kind: "pending" } : { kind: "done" };
  };

  const ask = async <Answered>(send: () => Promise<Answered>): Promise<Answered> => {
    await wait(latency);
    if (!online) throw new Error("The client is offline");
    const answer = await send();
    await wait(latency);
    return answer;
  };

  return {
    name: actor.kind === "user" ? actor.id : undefined,
    actor,
    view: (target) => {
      const stream = streamOf(target);
      const replica = replicas.get(stream);
      return replica ? Replica.view(aggregateOf(stream), replica) : undefined;
    },
    known: (target) => replicas.has(streamOf(target)),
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
        if (answers.has(key)) {
          untold.add(Part.answer(query));
          changedSoon();
        }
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
    submitFlow: (steps, { reverts } = {}) => {
      const flow = crypto.randomUUID();
      for (const step of steps) submit(step.target, step.kind, step.payload, flow, reverts);
      return flow;
    },
    hold: (steps) => {
      sendHeld();
      const flow = crypto.randomUUID();
      held = { flow, commands: steps.map(({ target, kind, payload }) => predict(target, kind, payload, flow)) };
      untold.add(Part.status);
      changed();
      return flow;
    },
    send: (flow) => {
      if (held?.flow === flow) sendHeld();
    },
    drop: (flow) => {
      if (held?.flow !== flow) return;
      const { commands } = held;
      held = undefined;
      for (const { target, command } of commands) {
        const stream = streamOf(target);
        setReplica(stream, Replica.confirm(replicas.get(stream) ?? Replica.empty, command.metadata.id));
        settledPending(stream);
      }
      untold.add(Part.status);
      changed();
    },
    resend: (id) => {
      const group = dropRejected(id);
      for (const { target, command, flow } of group) submit(target, command.kind, command.payload, flow, command.metadata.reverts);
      if (group.length > 0) changed();
    },
    discard: (id) => {
      if (dropRejected(id).length > 0) changed();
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
      // Before the retry can fail, which is told anew.
      changed();
    },
    dismissReads: (topics) => {
      setFailing(failing, new Set([...dismissed, ...topics]));
      changed();
    },
    pendingCount: () => [...replicas.values()].reduce((count, replica) => count + replica.pending.length, 0) - (held?.commands.length ?? 0),
    rejections: () => rejections,
    history: (request) => ask(() => server.history(request, actor)),
    pastBody: (request) => ask(() => server.pastBody(request, actor)),
    online: () => online,
    setOnline: (next) => {
      online = next;
      untold.add(Part.status);
      changed();
      deliverInbox();
      void pump();
      void pumpRequests();
    },
    latency: () => latency,
    setLatency: (ms) => {
      latency = ms;
      untold.add(Part.status);
      changed();
    },
    onArrival: (listener) => {
      arrivalListeners.add(listener);
      return () => arrivalListeners.delete(listener);
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    disconnect: () => {
      connection.close();
      clearTimeout(transitTimer);
      stopWaiting?.();
      for (const timer of lingering.values()) clearTimeout(timer);
      listeners.clear();
      rejectionListeners.clear();
      arrivalListeners.clear();
    },
  };
};
