import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ServerMessage } from "@/core/app/common/Connection";
import type { Push, Topic, TopicRead } from "@/core/app/common/Topic";
import { Actor } from "@/shared/core/es/Actor";
import { Command } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import type { Socket } from "./Network";
import { createWorkerServer, toldAfter } from "./WorkerServer";

type Sent = { path: string; body: { topics: Topic[]; command: { metadata: { idempotencyKey: string } } } };

/** A network that answers as `answer` says, 200 with what it returns, and records what is sent. */
const fakeNetwork = (answer: (sent: Sent) => unknown) => {
  const sent: Sent[] = [];
  const sockets: Socket[] = [];
  return {
    sent,
    sockets,
    network: {
      fetch: async (path: string, init?: RequestInit) => {
        const request = { path, body: JSON.parse(init?.body as string) } as Sent;
        sent.push(request);
        return Response.json(await answer(request));
      },
      open: () => {
        const socket: Socket = { send: () => {}, close: () => {}, onopen: null, onclose: null, onmessage: null };
        sockets.push(socket);
        return socket;
      },
    },
    push: (push: Push) => sockets.at(-1)!.onmessage!({ data: JSON.stringify(push) }),
    topicsOf: (path: string) => sent.filter((each) => each.path === path).map((each) => each.body.topics),
  };
};

const stream = "workspace:w";
const eventsOf = (...revisions: number[]): Push => ({
  kind: "events", topic: stream, events: revisions.map((revision) => ({ revision }) as StoredEvent), pieces: {},
});
const stateAt = (revision: number): TopicRead => ({ kind: "state", state: {}, revision, commands: [], pieces: {} });
/** The revisions `messages` bring, a state as `=`. */
const revisionsOf = (messages: ServerMessage[]) => messages.map((message) => {
  if (message.kind === "state") return `=${message.revision}`;
  return message.kind === "events" ? message.events.map((event) => event.revision).join() : message.kind;
});

/** A connection subscribed to `stream`, whose reads answer what `read` returns. */
const subscribed = async (read: () => TopicRead | Promise<TopicRead>) => {
  const fake = fakeNetwork(async ({ path, body }) =>
    (path === "/unsubscribe" ? {} : Promise.all(body.topics.map(async (topic) => ({ topic, read: await read() })))));
  const messages: ServerMessage[] = [];
  const connection = createWorkerServer(fake.network).connect(Actor.user("A"), (message) => messages.push(message));
  connection.subscribe([{ stream, after: 0 }]);
  fake.sockets[0]!.onopen!();
  await vi.advanceTimersByTimeAsync(1);
  return { ...fake, messages, connection };
};

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("a connection to the worker", () => {
  it("reads a stream as it subscribes, then follows its events, once each", async () => {
    const { push, messages } = await subscribed(() => stateAt(3));
    push(eventsOf(3, 4));
    push(eventsOf(4));
    push(eventsOf(5));
    expect(revisionsOf(messages)).toEqual(["=3", "4", "5"]);
  });

  it("reads a stream again on a gap in its events", async () => {
    let revision = 1;
    const { push, messages, topicsOf } = await subscribed(() => stateAt(revision));
    revision = 4;
    push(eventsOf(4));
    await vi.advanceTimersByTimeAsync(1);
    expect(topicsOf("/read")).toEqual([[stream]]);
    expect(revisionsOf(messages)).toEqual(["=1", "=4"]);
  });

  it("holds the events that arrive during a read until it is answered", async () => {
    let answer: (read: TopicRead) => void = () => {};
    const { push, messages } = await subscribed(() => new Promise((resolve) => (answer = resolve)));
    push(eventsOf(2));
    push(eventsOf(3));
    expect(messages).toEqual([]);
    answer(stateAt(2));
    await vi.advanceTimersByTimeAsync(1);
    expect(revisionsOf(messages)).toEqual(["=2", "3"]);
  });

  it("forgets a stream that may no longer be read, and reads it once it may again", async () => {
    const { push, messages } = await subscribed(() => stateAt(1));
    push({ kind: "forget", topic: stream });
    push({ kind: "resume", topic: stream });
    await vi.advanceTimersByTimeAsync(1);
    expect(revisionsOf(messages)).toEqual(["=1", "forget", "=1"]);
  });

  it("opens another socket when it closes, and subscribes to every topic anew", async () => {
    let revision = 1;
    const { sockets, messages, topicsOf } = await subscribed(() => stateAt(revision));
    revision = 2;
    sockets[0]!.onclose!();
    await vi.advanceTimersByTimeAsync(300);
    expect(sockets).toHaveLength(2);
    sockets[1]!.onopen!();
    await vi.advanceTimersByTimeAsync(1);
    expect(topicsOf("/subscribe")).toEqual([[stream], [stream]]);
    expect(revisionsOf(messages)).toEqual(["=1", "=2"]);
  });

  it("opens another socket when it stops answering", async () => {
    const { sockets } = await subscribed(() => stateAt(1));
    await vi.advanceTimersByTimeAsync(45_000);
    expect(sockets).toHaveLength(2);
  });

  it("answers every watch of the same query", async () => {
    const { connection, messages } = await subscribed(() => ({ kind: "answer", ids: ["r"], version: 1 }));
    connection.watch("first", { kind: "referentsOf", workspace: "w" });
    await vi.advanceTimersByTimeAsync(1);
    connection.watch("second", { kind: "referentsOf", workspace: "w" });
    await vi.advanceTimersByTimeAsync(1);
    expect(messages).toContainEqual({ kind: "answer", watch: "first", ids: ["r"] });
    expect(messages).toContainEqual({ kind: "answer", watch: "second", ids: ["r"] });
  });
});

describe("a command to the worker", () => {
  it("is sent again under the same idempotency key until it is answered", async () => {
    let failing = 2;
    const { sent, network } = fakeNetwork(() => {
      if (failing-- > 0) throw new TypeError("Failed to fetch");
      return { ok: true, events: [{ revision: 1 }] };
    });
    const server = createWorkerServer(network);
    const answer = server.dispatch({ kind: "workspace", id: "w" }, Command.create("rename", { name: "W" }), Actor.user("A"));
    await vi.advanceTimersByTimeAsync(2_000);
    expect((await answer).ok).toBe(true);
    expect(sent).toHaveLength(3);
    expect(new Set(sent.map(({ body }) => body.command.metadata.idempotencyKey)).size).toBe(1);
    expect(server.log()).toHaveLength(1);
  });
});

describe("a server reached on a session", () => {
  /** A network whose answers have the status `status`, for a browser signed in as `user`. */
  const signedIn = (status: number, user: { id: string; name: string } | null) => {
    const requests: { path: string; headers: Headers }[] = [];
    const opened: { path: string; socket: Socket }[] = [];
    const onEnded = vi.fn();
    const server = createWorkerServer({
      fetch: async (path, init) => {
        requests.push({ path, headers: new Headers(init?.headers) });
        return path === "/session" ? Response.json({ user, logins: [] }) : Response.json({ error: "" }, { status });
      },
      open: (path) => {
        const socket: Socket = { send: () => {}, close: () => {}, onopen: null, onclose: null, onmessage: null };
        opened.push({ path, socket });
        return socket;
      },
    }, { user: "ann", onEnded });
    const connect = () => server.connect(Actor.user("ann"), () => {});
    return { server, requests, opened, onEnded, connect };
  };

  it("names the user it expects, and tells once that the session ended", async () => {
    const { server, requests, onEnded } = signedIn(401, null);
    const command = Command.create("create", {});
    expect(await server.dispatch({ kind: "workspace", id: "w" }, command, Actor.user("ann"))).toMatchObject({ ok: false });
    await server.dispatch({ kind: "workspace", id: "w" }, command, Actor.user("ann"));
    expect(requests[0]!.headers.get("Expected-User")).toBe("ann");
    expect(requests[0]!.headers.get("Development-User")).toBeNull();
    expect(onEnded).toHaveBeenCalledTimes(1);
  });

  it("asks who is signed in when the server tells of the end, or the socket closes", async () => {
    const { opened, onEnded, connect } = signedIn(200, { id: "ben", name: "" });
    connect();
    expect(opened[0]!.path).toMatch(/&user=ann$/);
    opened[0]!.socket.onmessage!({ data: "ended" });
    await vi.advanceTimersByTimeAsync(1);
    expect(onEnded).toHaveBeenCalledTimes(1);

    const still = signedIn(200, { id: "ann", name: "" });
    still.connect();
    still.opened[0]!.socket.onclose!();
    await vi.advanceTimersByTimeAsync(300);
    expect(still.onEnded).not.toHaveBeenCalled();
    expect(still.opened).toHaveLength(2);
  });
});

describe("reading that keeps failing", () => {
  /** A connection to a server that fails every request about one of `broken`, with what it tells keeps failing. */
  const flaky = (topics: readonly string[], broken: Set<string>) => {
    const requests: string[][] = [];
    const sockets: Socket[] = [];
    const told: string[][] = [];
    const messages: ServerMessage[] = [];
    const connection = createWorkerServer({
      fetch: async (_, init) => {
        const { topics } = JSON.parse(init?.body as string) as { topics: Topic[] };
        requests.push(topics);
        if (topics.some((topic) => broken.has(topic))) return new Response(null, { status: 500 });
        return Response.json(topics.map((topic) => ({ topic, read: stateAt(1) })));
      },
      open: () => {
        const socket: Socket = { send: () => {}, close: () => {}, onopen: null, onclose: null, onmessage: null };
        sockets.push(socket);
        return socket;
      },
    }).connect(Actor.user("A"), (message) => messages.push(message), (failing) => told.push([...failing]));
    connection.subscribe(topics.map((each) => ({ stream: each, after: 0 })));
    return { connection, requests, sockets, told, messages };
  };
  const many = Array.from({ length: 30 }, (_, index) => `workspace:${index}`);

  it("is told of the topic that fails alone, while the others asked for with it are read", async () => {
    const { requests, sockets, told, messages, connection } = flaky(many, new Set(["workspace:7"]));
    sockets[0]!.onopen!();
    await vi.advanceTimersByTimeAsync(2000);
    expect(requests[0]).toEqual(many);
    expect(messages).toHaveLength(29);
    expect(told).toEqual([]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(told).toEqual([["workspace:7"]]);

    // Another topic does not wait for the one that fails.
    connection.subscribe([{ stream: "workspace:new", after: 0 }]);
    await vi.advanceTimersByTimeAsync(1);
    expect(messages).toHaveLength(30);
  });

  it("tries again by itself, and tells once the topic was read", async () => {
    const broken = new Set([stream]);
    const { sockets, told, messages } = flaky([stream], broken);
    sockets[0]!.onopen!();
    await vi.advanceTimersByTimeAsync(5000);
    broken.clear();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(told).toEqual([[stream], []]);
    expect(revisionsOf(messages)).toEqual(["=1"]);
  });

  it("reads at once when retried, and tells again when that fails too", async () => {
    const broken = new Set([stream]);
    const { connection, requests, sockets, told, messages } = flaky([stream], broken);
    sockets[0]!.onopen!();
    await vi.advanceTimersByTimeAsync(5000);
    const before = requests.length;
    connection.retry!();
    expect(told).toEqual([[stream], []]);
    await vi.advanceTimersByTimeAsync(1);
    expect(requests).toHaveLength(before + 1);
    expect(told).toEqual([[stream], [], [stream]]);
    broken.clear();
    connection.retry!();
    await vi.advanceTimersByTimeAsync(1);
    expect(revisionsOf(messages)).toEqual(["=1"]);
    // The delayed try it was waiting for is not made as well.
    const after = requests.length;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(requests).toHaveLength(after);
    connection.close();
  });

  it("is told of every topic while the server cannot be reached, and retrying opens the socket at once", async () => {
    const { connection, sockets, told, messages } = flaky([stream, "workspace:x"], new Set());
    for (let failed = 0; failed < toldAfter; failed++) {
      expect(told).toEqual([]);
      sockets.at(-1)!.onclose!();
      await vi.advanceTimersByTimeAsync(failed === toldAfter - 1 ? 1 : 2000);
    }
    expect(told).toEqual([[stream, "workspace:x"]]);
    const before = sockets.length;
    connection.retry!();
    expect(sockets).toHaveLength(before + 1);
    sockets.at(-1)!.onopen!();
    await vi.advanceTimersByTimeAsync(1);
    expect(messages).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(5000);
    expect(sockets).toHaveLength(before + 1);
    expect(told.at(-1)).toEqual([]);
  });
});
