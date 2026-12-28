import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { expect, it } from "vitest";

import type { Push, Topic, TopicRead } from "@/core/app/common/Topic";
import { WorkspaceAccess } from "@/core/authz/Access";
import { Details, ReferentId, WorkspaceId } from "@/core/domain/id";
import { Actor } from "@/shared/core/es/Actor";
import { uuidv7 } from "@/shared/fn/uuidv7";

import { alice, eventually, newWorkspace, request, send, stubOf } from "./testing";

/** A client of `user` with an open connection, and every push it got. */
const connect = async (user: string) => {
  const connection: string = crypto.randomUUID();
  const { webSocket } = await request(`/connect?connection=${connection}`, { headers: { Upgrade: "websocket" } });
  const pushes: Push[] = [];
  webSocket!.accept();
  webSocket!.addEventListener("message", ({ data }) => void pushes.push(JSON.parse(data as string) as Push));
  const post = (path: string, topics: readonly Topic[]) =>
    request(path, { method: "POST", headers: { "Development-User": user }, body: JSON.stringify({ connection, topics }) });
  const reads = async (path: string, topics: readonly Topic[]) => {
    const answers = (await (await post(path, topics)).json()) as { topic: Topic; read: TopicRead }[];
    return topics.map((topic) => answers.find((answer) => answer.topic === topic)!.read);
  };
  return {
    connection, pushes,
    close: () => webSocket!.close(),
    subscribe: (...topics: Topic[]) => reads("/subscribe", topics),
    read: (...topics: Topic[]) => reads("/read", topics),
    unsubscribe: (...topics: Topic[]) => post("/unsubscribe", topics),
    of: (topic: Topic) => pushes.filter((push) => push.topic === topic),
    /** The revisions of the events pushed of `topic`. */
    revisions: (topic: Topic) =>
      pushes.flatMap((push) => (push.topic === topic && push.kind === "events" ? push.events.map((event) => event.revision) : [])),
  };
};

const accepted = async (actor: Actor, target: { kind: string; id: string }, kind: string, payload: unknown) => {
  const result = await send(actor, target, kind, payload);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
};

/** A memo in a workspace of alice, where bob is a viewer, with a text chunk that holds `text`. */
const newMemo = async (text: string) => {
  const workspace = await newWorkspace();
  const access = { kind: "access", id: WorkspaceAccess.of(WorkspaceId.from(workspace.id)) as string };
  const memo = { kind: "referent", id: uuidv7() };
  const document = { kind: "document", id: Details.of(ReferentId.from(memo.id)) as string };
  const newChunk = async () => {
    const chunk = { kind: "textChunk", id: uuidv7() };
    await accepted(alice, chunk, "create", { id: chunk.id, document: document.id });
    return chunk;
  };
  await accepted(alice, access, "grant", { user: "bob", role: "viewer" });
  await accepted(alice, memo, "create", { id: memo.id, kind: "memo", label: "Notes", parent: workspace });
  await accepted(alice, document, "create", { id: document.id });
  const chunk = await newChunk();
  const piece = uuidv7();
  await accepted(alice, chunk, "writeText", { piece: { id: piece, text }, after: null });
  const link = async (target: string) => {
    const id = uuidv7();
    const at = { piece, offset: 0 };
    await accepted(alice, { kind: "link", id }, "create", {
      id, kind: "refersTo", source: { kind: "text", chunk: chunk.id, start: at, end: at }, target: { kind: "referent", id: target },
    });
    return id;
  };
  return { workspace, access, memo, document, chunk, piece, newChunk, link };
};

const topicOf = ({ kind, id }: { kind: string; id: string }): Topic => `${kind}:${id}`;

it("answers a subscribe with what a stream holds, and pushes each later event once", async () => {
  const { chunk, piece } = await newMemo("ES");
  const client = await connect("bob");
  const topic = topicOf(chunk);
  await eventually(async () => expect((await client.read(topic))[0]).toMatchObject({ kind: "state", revision: 2 }));
  const [read] = await client.subscribe(topic);
  expect(read).toMatchObject({ kind: "state", revision: 2, pieces: { [piece]: "ES" }, state: { id: chunk.id } });
  expect(read!.kind === "state" && read!.commands).toHaveLength(2);

  await accepted(alice, chunk, "writeText", { piece: { id: uuidv7(), text: "!" }, after: null });
  await accepted(alice, chunk, "writeText", { piece: { id: uuidv7(), text: "?" }, after: null });
  await eventually(async () => expect(client.revisions(topic)).toEqual([3, 4]));

  // Who follows a stream is kept while nothing happens to it.
  await evictDurableObject(stubOf("FANOUT", chunk.id));
  await accepted(alice, chunk, "writeText", { piece: { id: uuidv7(), text: "." }, after: null });
  await eventually(async () => expect(client.revisions(topic)).toEqual([3, 4, 5]));

  await client.unsubscribe(topic);
  await accepted(alice, chunk, "writeText", { piece: { id: uuidv7(), text: "," }, after: null });
  await eventually(async () => expect((await client.read(topic))[0]).toMatchObject({ revision: 6 }));
  expect(client.revisions(topic)).toEqual([3, 4, 5]);
});

it("tells a reader who lost their role to forget a stream, and to read it again once it is back", async () => {
  const { chunk, access } = await newMemo("ES");
  const client = await connect("bob");
  const topic = topicOf(chunk);
  await eventually(async () => expect((await client.subscribe(topic))[0]).toMatchObject({ kind: "state" }));

  await accepted(alice, access, "revoke", { user: "bob" });
  await eventually(async () => expect(client.of(topic).at(-1)).toEqual({ kind: "forget", topic }));
  const told = client.pushes.length;
  await accepted(alice, chunk, "writeText", { piece: { id: uuidv7(), text: "secret" }, after: null });
  const own = await connect("alice");
  await eventually(async () => expect((await own.read(topic))[0]).toMatchObject({ revision: 3 }));
  expect(client.pushes).toHaveLength(told);
  expect((await client.read(topic))[0]).toEqual({ kind: "unreadable" });

  await accepted(alice, access, "grant", { user: "bob", role: "viewer" });
  await eventually(async () => expect(client.of(topic).at(-1)).toEqual({ kind: "resume", topic }));
  expect((await client.read(topic))[0]).toMatchObject({ kind: "state", revision: 3 });
});

it("takes the text chunks of a document with it to another access, whose changes then decide", async () => {
  const { workspace, document, chunk } = await newMemo("ES");
  const client = await connect("bob");
  const topic = topicOf(chunk);
  await eventually(async () => expect((await client.subscribe(topic))[0]).toMatchObject({ kind: "state" }));

  const apart = { kind: "access", id: uuidv7() };
  await accepted(alice, apart, "create", { workspace: workspace.id, owner: "alice" });
  await accepted(alice, { kind: "assignment", id: document.id }, "assign", { access: apart.id });
  await eventually(async () => expect(client.of(topic).at(-1)).toEqual({ kind: "forget", topic }));
  await accepted(alice, apart, "grant", { user: "bob", role: "viewer" });
  await eventually(async () => expect(client.of(topic).at(-1)).toEqual({ kind: "resume", topic }));
});

it("follows a stream from before it exists, once its ID is assigned", async () => {
  const { workspace } = await newMemo("ES");
  const client = await connect("bob");
  const topic = { kind: "referent", id: uuidv7() };
  expect(await client.subscribe(topicOf(topic))).toEqual([{ kind: "unreadable" }]);
  await accepted(alice, topic, "create", { id: topic.id, kind: "topic", label: "ES", parent: workspace });
  await eventually(async () => expect(client.of(topicOf(topic))).toContainEqual({ kind: "resume", topic: topicOf(topic) }));
});

it("answers a discovery query from what refers to an ID, and pushes each change of it", async () => {
  const { workspace, memo, chunk, link } = await newMemo("ES");
  const client = await connect("bob");
  const referents: Topic = `referentsOf:${workspace.id}`;
  const links: Topic = `linksOfChunk:${chunk.id}`;
  await eventually(async () => expect((await client.subscribe(referents, links))).toMatchObject([{ kind: "answer", ids: [memo.id] }, { ids: [] }]));

  const created = await link(memo.id);
  await eventually(async () => expect(client.of(links).at(-1)).toMatchObject({ kind: "answer", ids: [created] }));
  await accepted(alice, { kind: "link", id: created }, "delete", {});
  await eventually(async () => expect(client.of(links).at(-1)).toMatchObject({ kind: "answer", ids: [] }));
  expect((await (await connect("carol")).read(links))[0]).toEqual({ kind: "unreadable" });
});

it("gives the links and the text of what is moved to the text chunk it is moved to", async () => {
  const { memo, chunk, piece, newChunk, link } = await newMemo("移す文");
  const target = await newChunk();
  const before = await link(memo.id);
  const client = await connect("bob");
  const links: Topic = `linksOfChunk:${target.id}`;
  await eventually(async () => expect((await client.subscribe(links, topicOf(target)))).toMatchObject([{ ids: [] }, { kind: "state" }]));

  const at = (offset: number) => ({ piece, offset });
  await accepted(alice, chunk, "beginMoveOut", { moveId: uuidv7(), from: at(0), to: at(2), target: target.id, after: null });
  await eventually(async () => expect(client.of(topicOf(target)).at(-1)).toMatchObject({ kind: "events", pieces: { [piece]: "移す文" } }));
  await eventually(async () => expect(client.of(links).at(-1)).toMatchObject({ ids: [before] }));
  await accepted(alice, { kind: "link", id: before }, "delete", {});
  await eventually(async () => expect(client.of(links).at(-1)).toMatchObject({ ids: [] }));
});

it("drops the subscriptions of a connection that was closed", async () => {
  const { chunk } = await newMemo("ES");
  const client = await connect("bob");
  await eventually(async () => expect((await client.subscribe(topicOf(chunk)))[0]).toMatchObject({ kind: "state" }));
  client.close();
  let text = 0;
  await eventually(async () => {
    await accepted(alice, chunk, "writeText", { piece: { id: uuidv7(), text: `${text++}` }, after: null });
    const count = await runInDurableObject(stubOf("FANOUT", chunk.id), (_, { storage }) =>
      storage.sql.exec("SELECT * FROM subscriptions").toArray().length);
    expect(count).toBe(0);
  });
});

it("refuses topics of no kind it knows, and a connection that is no WebSocket", async () => {
  const client = await connect("bob");
  expect((await client.unsubscribe(`constructor:${uuidv7()}`)).status).toBe(400);
  expect((await client.unsubscribe("workspace:1")).status).toBe(400);
  expect((await request(`/connect?connection=${uuidv7()}`)).status).toBe(426);
});

it("lists a workspace for whoever is granted a role on it, while they are, and tells nobody else", async () => {
  const [ann, ben] = [uuidv7(), uuidv7()];
  const workspace = { kind: "workspace", id: uuidv7() };
  const access = { kind: "access", id: WorkspaceAccess.of(WorkspaceId.from(workspace.id)) as string };
  const lists = { ann: `workspacesOf:${ann}`, ben: `workspacesOf:${ben}` };
  const client = await connect(ben);
  expect(await client.subscribe(lists.ben, lists.ann)).toEqual([{ kind: "answer", ids: [], version: 0 }, { kind: "unreadable" }]);

  await accepted(Actor.user(ann), workspace, "create", { id: workspace.id, name: "Learning" });
  await accepted(Actor.user(ann), access, "grant", { user: ben, role: "viewer" });
  await eventually(async () => expect(client.of(lists.ben)).toMatchObject([{ kind: "answer", ids: [access.id] }]));
  const owner = await connect(ann);
  await eventually(async () => expect(await owner.read(lists.ann)).toMatchObject([{ ids: [access.id] }]));

  await accepted(Actor.user(ann), access, "revoke", { user: ben });
  await eventually(async () => expect(client.of(lists.ben).at(-1)).toMatchObject({ kind: "answer", ids: [] }));
  expect(client.of(lists.ann)).toEqual([]);
});
