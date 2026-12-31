import type { ServerMessage } from "@/core/app/common/Connection";
import { isAnswerKind, topicOf, type Push, type Topic, type TopicRead } from "@/core/app/common/Topic";
import type { HistoryPage } from "@/core/domain/readModel/History";
import type { PastBody } from "@/core/domain/readModel/PastBody";
import type { Actor } from "@/shared/core/es/Actor";
import { streamOf, targetOf, type Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";
import { syncLogger } from "@/web/logger";

import type { User } from "./Account";
import { reach, retryDelay, wait, type Network, type Socket } from "./Network";
import type { Answer, Server, ServerConnection } from "./Server";

export type WorkerServer = Server & {
  canRead: (target: Target, actor: Actor) => Promise<boolean>;
  /** The events that the commands sent from here led to directly, in the order they were answered. */
  log: () => readonly StoredEvent[];
  follow: (listener: () => void) => () => void;
};

const topicsPerRequest = 50;

/** How many times in a row a topic fails to be read, or the socket to open, before it is told: for about 4 s. */
export const toldAfter = 5;

/** In milliseconds. A connection that did not answer the last check is opened anew. */
const checkEvery = 20_000;

/**
 * `held`: the revision or version delivered last. `asked`: the number of the read under way, whose answer is not to be
 * taken once another began or the topic was forgotten. Pushes wait in `waiting` for it. `subscribed`: whether the open
 * socket is known to carry its pushes. `failures`: how many reads failed since the last that did not.
 */
type Entry = { held: number | undefined; asked: number | undefined; waiting: Push[]; subscribed: boolean; failures: number };

/**
 * When the socket closes, it opens another and subscribes to every topic anew, so that what was missed is read.
 *
 * What fails is tried again until it succeeds, each topic after a delay of its own, so that one that keeps failing
 * holds up no other. As a request fails as a whole, topics that failed together are asked for in ever smaller requests.
 */
const openConnection = (p: {
  network: Network;
  headers: Record<string, string>;
  /** The user whose session cookie the requests carry, or `undefined` when `headers` name who sends them. */
  user: string | undefined;
  /** Called when the server refuses the session of `user`. */
  onEnded: () => void;
  deliver: (message: ServerMessage) => void;
  onFailing: (topics: ReadonlySet<Topic>) => void;
}): ServerConnection => {
  const entries = new Map<Topic, Entry>();
  const watches = new Map<string, Topic>();
  // What to ask next of each topic. The latest wins, and one round of requests ends before the next begins, so that a
  // topic let go and taken again is never let go by a late request.
  const wanted = new Map<Topic, "subscribe" | "unsubscribe" | "read">();
  let connection = "";
  let socket: Socket | undefined;
  let open = false;
  let closed = false;
  // Of opening the socket, and of unsubscribing, in a row.
  let failures = 0;
  let unsubscribeFailures = 0;
  let reopening: ReturnType<typeof setTimeout> | undefined;
  let failing: ReadonlySet<Topic> = new Set();
  let asked = 0;
  let asking = false;
  let check: ReturnType<typeof setInterval> | undefined;

  /** By subscribing to the topic, unless it is subscribed to already. */
  const ask = (topic: Topic) => {
    const entry = entries.get(topic);
    if (!entry) return;
    entry.asked = ++asked;
    wanted.set(topic, entry.subscribed ? "read" : "subscribe");
    void requestAll();
  };

  const tellFailing = () => {
    if (closed) return;
    const next = new Set([...entries].filter(([, entry]) => failures >= toldAfter || entry.failures >= toldAfter).map(([topic]) => topic));
    if (next.size === failing.size && [...next].every((topic) => failing.has(topic))) return;
    failing = next;
    p.onFailing(next);
  };

  const deliverAnswer = (topic: Topic, ids: string[]) => {
    for (const [watch, watched] of watches) if (watched === topic) p.deliver({ kind: "answer", watch, ids });
  };

  const takePush = (entry: Entry, push: Push) => {
    const { topic } = push;
    switch (push.kind) {
      case "forget":
        entry.held = undefined;
        entry.asked = undefined;
        entry.waiting = [];
        if (isAnswerKind(targetOf(topic).kind)) deliverAnswer(topic, []);
        else p.deliver({ kind: "forget", stream: topic });
        return;
      case "resume":
        ask(topic);
        return;
      case "answer":
        if (entry.asked !== undefined) entry.waiting.push(push);
        else if (entry.held === undefined || push.version > entry.held) {
          entry.held = push.version;
          deliverAnswer(topic, push.ids);
        }
        return;
      case "events": {
        if (entry.asked !== undefined) {
          entry.waiting.push(push);
          return;
        }
        const held = entry.held ?? 0;
        const events = push.events.filter((event) => event.revision > held);
        if (events.length === 0) return;
        if (events[0]!.revision !== held + 1) {
          ask(topic);
          return;
        }
        entry.held = events.at(-1)!.revision;
        p.deliver({ kind: "events", stream: topic, events, pieces: push.pieces });
      }
    }
  };

  const takeRead = (topic: Topic, entry: Entry, read: TopicRead) => {
    entry.asked = undefined;
    if (read.kind === "state") {
      entry.held = read.revision;
      const { state, revision, commands, pieces } = read;
      p.deliver({ kind: "state", stream: topic, state, revision, commands, pieces });
    } else if (read.kind === "answer") {
      entry.held = read.version;
      deliverAnswer(topic, read.ids);
    } else {
      entry.held = undefined;
      if (isAnswerKind(targetOf(topic).kind)) deliverAnswer(topic, []);
    }
    const waiting = entry.waiting.splice(0);
    for (const push of waiting) takePush(entry, push);
  };

  /** Each after its delay, unless it was asked for otherwise or let go by then. */
  const askLater = (how: "subscribe" | "unsubscribe" | "read", topics: readonly Topic[], numbers: ReadonlyMap<Topic, number | undefined>) => {
    if (how === "unsubscribe") {
      unsubscribeFailures += 1;
      setTimeout(() => {
        for (const topic of topics) if (!entries.has(topic) && !wanted.has(topic)) wanted.set(topic, how);
        void requestAll();
      }, retryDelay(unsubscribeFailures));
      return;
    }
    for (const topic of topics) {
      const entry = entries.get(topic);
      if (!entry || entry.asked === undefined || entry.asked !== numbers.get(topic)) continue;
      entry.failures += 1;
      const { asked: number } = entry;
      setTimeout(() => {
        if (entries.get(topic) === entry && entry.asked === number) ask(topic);
      }, retryDelay(entry.failures));
    }
    tellFailing();
  };

  /** Has `topics` asked for again later when the request fails. */
  const request = async (how: "subscribe" | "unsubscribe" | "read", topics: readonly Topic[]): Promise<void> => {
    const sentOn = connection;
    const numbers = new Map(topics.map((topic) => [topic, entries.get(topic)?.asked]));
    try {
      const response = await p.network.fetch(`/${how}`, {
        method: "POST", headers: p.headers, body: JSON.stringify({ connection: sentOn, topics }),
      });
      if (response.status === 401) {
        p.onEnded();
        return;
      }
      if (!response.ok) throw new Error(`/${how} answered ${response.status}`);
      if (how === "unsubscribe") {
        unsubscribeFailures = 0;
        return;
      }
      const answers = await response.json() as { topic: Topic; read: TopicRead }[];
      if (sentOn !== connection) return;
      for (const { topic, read } of answers) {
        const entry = entries.get(topic);
        if (!entry) continue;
        entry.failures = 0;
        entry.subscribed = true;
        if (entry.asked !== undefined && entry.asked === numbers.get(topic)) takeRead(topic, entry, read);
      }
      tellFailing();
    } catch (error) {
      if (closed || sentOn !== connection) return;
      syncLogger.warn("A request to the server failed, and is sent again: {error}", { error });
      askLater(how, topics, numbers);
    }
  };

  const requestAll = async (): Promise<void> => {
    if (asking) return;
    asking = true;
    try {
      // What the current task asks for goes in the same requests.
      await wait(0);
      while (open && wanted.size > 0) {
        const requests: Promise<void>[] = [];
        for (const how of ["unsubscribe", "subscribe", "read"] as const) {
          const bySize = new Map<number, Topic[]>();
          for (const [topic, each] of wanted) {
            if (each !== how) continue;
            const size = Math.ceil(topicsPerRequest / 4 ** (entries.get(topic)?.failures ?? 0));
            bySize.set(size, [...bySize.get(size) ?? [], topic]);
          }
          for (const [size, topics] of bySize) {
            for (let at = 0; at < topics.length; at += size) requests.push(request(how, topics.slice(at, at + size)));
          }
        }
        wanted.clear();
        await Promise.all(requests);
      }
    } finally {
      asking = false;
    }
  };

  /** A socket that closes does not tell whether the session has ended. */
  const checkSession = async (): Promise<void> => {
    if (p.user === undefined) return;
    const response = await p.network.fetch("/session").catch(() => undefined);
    if (closed || !response?.ok) return;
    const { user } = await response.json() as { user: User | null };
    if (user?.id !== p.user) p.onEnded();
  };

  const connect = () => {
    connection = crypto.randomUUID();
    const current = p.network.open(`/connect?connection=${connection}${p.user === undefined ? "" : `&user=${p.user}`}`);
    socket = current;
    let answered = true;
    current.onopen = () => {
      if (socket !== current) return;
      open = true;
      failures = 0;
      wanted.clear();
      for (const [topic, entry] of entries) {
        entry.waiting = [];
        entry.subscribed = false;
        ask(topic);
      }
      tellFailing();
      check = setInterval(() => {
        if (!answered) {
          current.close();
          lost();
          return;
        }
        answered = false;
        current.send("ping");
      }, checkEvery);
    };
    current.onmessage = ({ data }) => {
      answered = true;
      if (socket !== current || data === "pong") return;
      if (data === "ended") {
        void checkSession();
        return;
      }
      const push = JSON.parse(data as string) as Push;
      const entry = entries.get(push.topic);
      if (entry) takePush(entry, push);
    };
    const lost = () => {
      if (socket !== current) return;
      socket = undefined;
      open = false;
      clearInterval(check);
      if (closed) return;
      failures += 1;
      tellFailing();
      void checkSession();
      reopening = setTimeout(reopen, retryDelay(failures));
    };
    current.onclose = lost;
  };
  const reopen = () => {
    clearTimeout(reopening);
    reopening = undefined;
    if (!closed) connect();
  };
  connect();

  const add = (topic: Topic) => {
    if (entries.has(topic)) return;
    entries.set(topic, { held: undefined, asked: undefined, waiting: [], subscribed: false, failures: 0 });
    ask(topic);
    if (failures >= toldAfter) tellFailing();
  };
  const remove = (topic: Topic) => {
    if (!entries.delete(topic)) return;
    wanted.set(topic, "unsubscribe");
    void requestAll();
    if (failing.has(topic)) tellFailing();
  };

  return {
    subscribe: (streams) => {
      for (const { stream } of streams) add(stream);
    },
    unsubscribe: (streams) => {
      for (const stream of streams) remove(stream);
    },
    watch: (id, query) => {
      const topic = topicOf(query);
      watches.set(id, topic);
      // Another watch of the same query was answered before this one.
      if (entries.has(topic)) ask(topic);
      else add(topic);
    },
    unwatch: (id) => {
      const topic = watches.get(id);
      watches.delete(id);
      if (topic !== undefined && ![...watches.values()].includes(topic)) remove(topic);
    },
    retry: () => {
      // No longer told, and told again if this try fails too.
      const failed = [...failing];
      failures = Math.min(failures, toldAfter - 1);
      for (const topic of failed) {
        const entry = entries.get(topic);
        if (entry) entry.failures = Math.min(entry.failures, toldAfter - 1);
      }
      tellFailing();
      if (reopening !== undefined) reopen();
      else if (open) for (const topic of failed) ask(topic);
    },
    close: () => {
      closed = true;
      open = false;
      clearTimeout(reopening);
      clearInterval(check);
      entries.clear();
      socket?.close();
    },
  };
};

/**
 * A command is sent until the server answers it, under an idempotency key, so that one whose answer was lost takes
 * effect once.
 *
 * With `signedIn`, everything is sent as `user` on the session cookie of the browser, and `onEnded` is called, once,
 * when the server no longer takes it for that user's. Without, a development build of the server takes the actor that
 * each request names.
 * @example
 *   const server = createWorkerServer(browserNetwork("/api"), { user: user.id, onEnded: showLogin });
 */
export const createWorkerServer = (network: Network, signedIn?: { user: string; onEnded: () => void }): WorkerServer => {
  let ended = false;
  const onEnded = () => {
    if (!signedIn || ended) return;
    ended = true;
    signedIn.onEnded();
  };
  const guestTokens = new Map<string, string>();
  const log: StoredEvent[] = [];
  const listeners = new Set<() => void>();

  const headersOf = (actor: Actor): Record<string, string> => {
    const json = { "Content-Type": "application/json" };
    if (signedIn) return { ...json, "Expected-User": signedIn.user };
    if (actor.kind === "user") return { ...json, "Development-User": encodeURIComponent(actor.id) };
    const token = actor.kind === "anonymous" ? guestTokens.get(actor.id) : undefined;
    if (token === undefined) throw new Error("The actor is not signed in");
    return { ...json, "Guest-Token": token };
  };

  const send = async (path: string, init: RequestInit): Promise<Response> => {
    const response = await reach(network, path, init);
    if (response.status === 401) onEnded();
    return response;
  };

  /** Once, for what the user asks to see. `undefined` for what `actor` may not read. */
  const ask = async <Answered>(path: string, request: unknown, actor: Actor): Promise<Answered | undefined> => {
    const response = await network.fetch(path, { method: "POST", headers: headersOf(actor), body: JSON.stringify(request) });
    if (response.status === 401) onEnded();
    if (response.status === 404) return undefined;
    if (!response.ok) throw new Error(`${path} answered ${response.status}`);
    return await response.json() as Answered;
  };

  return {
    dispatch: async (target, command, actor): Promise<Answer> => {
      const metadata = { ...command.metadata, idempotencyKey: command.metadata.idempotencyKey ?? command.metadata.id };
      const response = await send("/command", {
        method: "POST", headers: headersOf(actor), body: JSON.stringify({ target, command: { ...command, metadata } }),
      });
      const answer = await response.json() as Answer | { error: unknown };
      if (!("ok" in answer)) return { ok: false, error: answer.error };
      if (answer.ok) {
        log.push(...answer.events);
        for (const listener of listeners) listener();
      }
      return answer;
    },
    signInAsGuest: async (token) => {
      const response = await send("/guest", { method: "POST", body: JSON.stringify(token === undefined ? {} : { token }) });
      if (!response.ok) throw new Error(`/guest answered ${response.status}`);
      const session = await response.json() as { token: string; actor: Actor };
      if (session.actor.kind === "anonymous") guestTokens.set(session.actor.id, session.token);
      return session;
    },
    connect: (actor, deliver, onFailing = () => {}) => openConnection({
      network, headers: headersOf(actor), user: signedIn?.user, onEnded, deliver, onFailing,
    }),
    history: (request, actor) => ask<HistoryPage>("/history", request, actor),
    pastBody: (request, actor) => ask<PastBody>("/history/body", request, actor),
    canRead: async (target, actor) =>
      (await send(`/streams/${streamOf(target).replace(":", "/")}`, { headers: headersOf(actor) })).ok,
    log: () => log,
    follow: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};
