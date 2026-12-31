import { aggregates } from "@/core/app/common/aggregates";
import { isAnswerKind, type Push, type Topic, type TopicRead } from "@/core/app/common/Topic";
import type { AssignmentState } from "@/core/authz/Assignment";
import { assignmentChangesOf } from "@/core/authz/AssignmentChanges";
import type { DocumentId } from "@/core/domain/id";
import { History, type HistoryCursor } from "@/core/domain/readModel/History";
import { PastBody } from "@/core/domain/readModel/PastBody";
import { referencesOf } from "@/core/domain/readModel/References";
import { Actor } from "@/shared/core/es/Actor";
import { DomainEvent } from "@/shared/core/es/DomainEvent";
import { Command, streamOf, targetOf, type AnyCommand, type Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";
import type { Step } from "@/web/notes/Annotate";
import type { Network, Socket } from "@/web/sync/Network";

type Stream = { state: unknown; events: StoredEvent[]; pieces: Record<string, string> };

type References = { present: Set<string>; ever: Set<string>; version: number };

/** How many of the latest commands of a stream are named with its state, as the worker does. */
const namedCommands = 64;

export type MemoryWorker = {
  network: Network;
  /** As `actor`, at the time `at`. Throws when a step is refused. */
  run: (steps: Iterable<Step>, actor: Actor, at?: number) => Promise<void>;
  /** Called with each request and each push. */
  onTraffic: (listener: () => void) => void;
  /** Of every stream. */
  events: () => number;
  stream: (target: Target) => Stream | undefined;
};

/**
 * Answers the requests of a `WorkerServer` as `@/worker` does, message by message, but from memory and with no one
 * refused, so that a client can be measured without a server.
 */
export const createMemoryWorker = (): MemoryWorker => {
  const streams = new Map<string, Stream>();
  const references = new Map<Topic, References>();
  const subscribed = new Set<Topic>();
  let socket: Socket | undefined;
  let noteTraffic = () => {};

  // Each push is a task of its own, as the messages of a WebSocket are.
  const channel = new MessageChannel();
  const pushes: string[] = [];
  channel.port1.onmessage = () => {
    noteTraffic();
    socket?.onmessage?.({ data: pushes.shift()! });
  };
  const push = (message: Push) => {
    if (!subscribed.has(message.topic)) return;
    pushes.push(JSON.stringify(message));
    channel.port2.postMessage(null);
  };

  const referencesTo = (topic: Topic): References => {
    const known = references.get(topic) ?? { present: new Set(), ever: new Set(), version: 0 };
    references.set(topic, known);
    return known;
  };

  const refer = (target: Target, before: unknown, after: unknown) => {
    const topicsOf = (state: unknown) => new Set(referencesOf(target, state).map(({ query, to }) => `${query}:${to}`));
    const [old, now] = [topicsOf(before), topicsOf(after)];
    for (const topic of new Set([...old, ...now])) {
      if (old.has(topic) === now.has(topic)) continue;
      const known = referencesTo(topic);
      if (now.has(topic)) known.present.add(target.id);
      else known.present.delete(target.id);
      known.ever.add(target.id);
      known.version += 1;
      push({ kind: "answer", topic, ids: [...known.present], version: known.version });
    }
  };

  const dispatch = async (target: Target, command: AnyCommand, actor: Actor, at: number) => {
    const stream = streamOf(target);
    const held = streams.get(stream) ?? { state: undefined, events: [], pieces: {} };
    const aggregate = aggregates[target.kind]!;
    const result = aggregate.handle(held.state, { ...command, metadata: { ...command.metadata, actor } });
    if (!result.ok) return result;
    const before = held.state;
    const added = result.events.map((event, index): StoredEvent => ({
      ...event,
      stream,
      revision: held.events.length + index + 1,
      metadata: {
        id: DomainEvent.Id.from(crypto.randomUUID()),
        timestamp: DomainEvent.Timestamp.from(at),
        causationId: command.metadata.id,
        correlationId: command.metadata.correlationId ?? command.metadata.id,
        actor,
      },
    }));
    for (const event of added) {
      held.state = aggregate.apply(held.state, event);
      held.events.push(event);
      if (event.kind !== "textWritten") continue;
      const { piece } = event.payload as { piece: { id: string; text: string } };
      held.pieces[piece.id] = piece.text;
    }
    streams.set(stream, held);
    push({ kind: "events", topic: stream, events: added, pieces: {} });
    refer(target, before, held.state);
    for (const event of added) {
      const changes = await assignmentChangesOf(event, {
        assignment: async (id) => streams.get(`assignment:${id}`)?.state as AssignmentState | undefined,
        followersOf: () => [],
      });
      for (const change of changes) await dispatch(change.target, Command.create(change.kind, change.payload), Actor.system, at);
    }
    return { ok: true, events: added } as const;
  };

  const readTopic = (topic: Topic): TopicRead => {
    if (isAnswerKind(targetOf(topic).kind)) {
      const { present, version } = referencesTo(topic);
      return { kind: "answer", ids: [...present], version };
    }
    const held = streams.get(topic);
    if (!held) return { kind: "unreadable" };
    const commands = held.events.slice(-namedCommands).flatMap(({ metadata }) => metadata.causationId ?? []);
    return { kind: "state", state: held.state, revision: held.events.length, commands, pieces: held.pieces };
  };

  const linksEverOf = async (chunk: string) => [...referencesTo(`linksOfChunk:${chunk}`).ever];

  const answer = async (path: string, body: any): Promise<unknown> => {
    switch (path) {
      case "/subscribe":
      case "/read":
        return (body.topics as Topic[]).map((topic) => {
          subscribed.add(topic);
          return { topic, read: readTopic(topic) };
        });
      case "/unsubscribe":
        for (const topic of body.topics as Topic[]) subscribed.delete(topic);
        return {};
      case "/command":
        return dispatch(body.target as Target, body.command as AnyCommand, owner, Date.now());
      case "/history":
        return History.page({
          document: body.document as DocumentId,
          before: body.before as HistoryCursor | undefined,
          limit: body.limit as number,
          read: async (stream, before) => {
            const end = before === undefined ? undefined : before - 1;
            return (streams.get(stream)?.events ?? []).slice(0, end).slice(-500).reverse();
          },
          linksEverOf,
        });
      case "/history/body":
        return PastBody.read({
          document: body.document as DocumentId,
          at: body.at as number,
          read: async (target, at) => {
            const held = streams.get(streamOf(target));
            return PastBody.stateOf({ target, events: held?.events ?? [], at, textOf: (piece) => held?.pieces[piece] });
          },
          linksEverOf,
        });
      default:
        throw new Error(`Not answered in memory: ${path}`);
    }
  };

  return {
    network: {
      fetch: async (path, init) => {
        noteTraffic();
        return Response.json(await answer(path, JSON.parse(init?.body as string)));
      },
      open: () => {
        const opened: Socket = { send: () => {}, close: () => {}, onopen: null, onclose: null, onmessage: null };
        socket = opened;
        setTimeout(() => opened.onopen?.());
        return opened;
      },
    },
    run: async (steps, actor, at = Date.now()) => {
      for (const { target, kind, payload } of steps) {
        const result = await dispatch(target, Command.create(kind, payload, { now: at }), actor, at);
        if (!result.ok) throw new Error(`${kind} of ${streamOf(target)} was refused: ${JSON.stringify(result.error)}`);
      }
    },
    onTraffic: (listener) => {
      noteTraffic = listener;
    },
    events: () => [...streams.values()].reduce((count, { events }) => count + events.length, 0),
    stream: (target) => streams.get(streamOf(target)),
  };
};

/** Who owns the workspaces of the measurements. */
export const owner = Actor.user("owner");
