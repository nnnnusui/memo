import { describe, expect, it } from "vitest";

import { WorkspaceAccess } from "@/core/authz/Access";
import { Actor } from "@/shared/core/es/Actor";
import { PieceId, type DocumentId, type TextChunkId } from "@/core/domain/id";
import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import type { DocumentState } from "@/core/domain/model/Document";
import { Annotate } from "@/web/notes/Annotate";
import { VisibleText } from "@/web/text/VisibleText";
import { settle, useVirtualTime } from "@/web/virtualTime";

import { memoryGuestToken } from "./GuestToken";
import { startLocalServer } from "@/server/LocalServer";
import { seedNote } from "./seed";
import { connectClient, Part, type ClientSession } from "./ClientSession";
import type { Socket } from "./Network";
import { signInAsGuest } from "./Server";
import { createWorkerServer } from "./WorkerServer";

useVirtualTime();

const charsOf = (session: ClientSession, chunk: TextChunkId) => {
  const state = session.view({ kind: "textChunk", id: chunk }) as TextChunkState | undefined;
  return state ? VisibleText.of(state.placement, session.pieceText) : [];
};
const textOf = (session: ClientSession, chunk: TextChunkId) => charsOf(session, chunk).map((c) => c.text).join("");

const blocksOf = (session: ClientSession, id: DocumentId) =>
  (session.view({ kind: "document", id }) as DocumentState | undefined)?.blocks.map((block) => block.id);

/** As the editor commits a draft. */
const edit = (session: ClientSession, chunk: TextChunkId, next: string) => {
  for (const command of VisibleText.diff(charsOf(session, chunk), next, PieceId.generate)) {
    session.submit({ kind: "textChunk", id: chunk }, command.kind, command.payload);
  }
};

const setup = async () => {
  const server = startLocalServer();
  const { workspace, document, chunk, stored } = seedNote(server, "A", { B: "editor" });
  await stored;
  const a = connectClient(server, Actor.user("A"), { latency: 0, grace: 0 });
  const b = connectClient(server, Actor.user("B"), { latency: 0, grace: 0 });
  const target = { kind: "textChunk", id: chunk };
  a.retain(target);
  b.retain(target);
  await settle();
  return { server, workspace, document, chunk, a, b };
};

describe("client sessions on a local server", () => {
  it("come back as the same guest with the token they kept, and as a new one without it", async () => {
    const server = startLocalServer();
    const kept = memoryGuestToken();
    const first = connectClient(server, await signInAsGuest(server, kept));
    const again = connectClient(server, await signInAsGuest(server, kept));
    const other = connectClient(server, await signInAsGuest(server, memoryGuestToken()));
    expect(first.actor.kind).toBe("anonymous");
    expect(Actor.same(again.actor, first.actor)).toBe(true);
    expect(Actor.same(other.actor, first.actor)).toBe(false);
    for (const session of [first, again, other]) session.disconnect();
    server.stop();
  });

  it("read the stored note when they retain it, and the links on it when they watch them", async () => {
    const { chunk, a, b } = await setup();
    expect(textOf(a, chunk)).toMatch(/^Event Sourcing では/);
    expect(textOf(b, chunk)).toBe(textOf(a, chunk));
    const query = { kind: "linksOfChunk", chunk } as const;
    expect(a.answer(query)).toBeUndefined();
    a.watch(query);
    await settle();
    // The link from the topic mentioned in the text.
    expect(a.answer(query)).toHaveLength(1);
  });

  it("read only what they retain, and resume a stream retained again after the revision they kept", async () => {
    const { server, chunk, a } = await setup();
    const target = { kind: "textChunk", id: chunk };
    expect(a.subscribed()).toEqual([`textChunk:${chunk}`]);

    const c = connectClient(server, Actor.user("A"), { latency: 0, grace: 0 });
    const release = c.retain(target);
    await settle();
    const before = textOf(c, chunk);
    release();
    await settle();
    expect(c.subscribed()).toEqual([]);

    edit(a, chunk, `${before}!`);
    await settle();
    expect(textOf(c, chunk)).toBe(before);
    c.retain(target);
    await settle();
    expect(textOf(c, chunk)).toBe(`${before}!`);
  });

  it("keep a stream with pending commands subscribed until they are confirmed, and a released one for the grace period", async () => {
    const { server, chunk } = await setup();
    const c = connectClient(server, Actor.user("A"), { latency: 10, grace: 30 });
    const release = c.retain({ kind: "textChunk", id: chunk });
    await settle(40);
    release();
    expect(c.subscribed()).toEqual([`textChunk:${chunk}`]);
    await settle(60);
    expect(c.subscribed()).toEqual([]);

    c.submit({ kind: "textChunk", id: chunk }, "writeText", { piece: { id: PieceId.generate(), text: "!" }, after: null });
    expect(c.subscribed()).toEqual([`textChunk:${chunk}`]);
    await settle(100);
    expect(c.pendingCount()).toBe(0);
    await settle(60);
    expect(c.subscribed()).toEqual([]);
  });

  it("forget a stream and its text when their access is revoked, and read it again from the start once it is back", async () => {
    const { workspace, chunk, a, b } = await setup();
    const access = { kind: "access", id: WorkspaceAccess.of(workspace) };
    const before = textOf(b, chunk);
    const pieces = (b.view({ kind: "textChunk", id: chunk }) as TextChunkState).placement.map((range) => range.span.piece);

    a.submit(access, "revoke", { user: "B" });
    await settle(40);
    expect(b.view({ kind: "textChunk", id: chunk })).toBeUndefined();
    expect(pieces.map((piece) => b.pieceText(piece))).toEqual(pieces.map(() => undefined));
    expect(b.subscribed()).toContain(`textChunk:${chunk}`);

    a.submit(access, "grant", { user: "B", role: "viewer" });
    await settle(40);
    expect(textOf(b, chunk)).toBe(before);
  });

  it("show an edit at once and on the other client after the server stores it", async () => {
    const { chunk, a, b } = await setup();
    const before = textOf(a, chunk);
    edit(a, chunk, `${before}!`);
    expect(textOf(a, chunk)).toBe(`${before}!`);
    expect(a.pendingCount()).toBe(1);

    await settle();
    expect(textOf(b, chunk)).toBe(`${before}!`);
    expect(a.pendingCount()).toBe(0);
  });

  it("converge when an offline client comes back online", async () => {
    const { chunk, a, b } = await setup();
    const before = textOf(a, chunk);
    b.setOnline(false);
    edit(a, chunk, `A${before}`);
    edit(b, chunk, `${before}B`);
    await settle();
    expect(textOf(b, chunk)).toBe(`${before}B`);

    b.setOnline(true);
    await settle();
    expect(textOf(a, chunk)).toBe(`A${before}B`);
    expect(textOf(b, chunk)).toBe(textOf(a, chunk));
    expect(b.pendingCount()).toBe(0);
  });

  it("keep what others typed in a text that is removed at the same time, and tell nobody that it was removed twice", async () => {
    const { chunk, a, b } = await setup();
    const before = textOf(a, chunk);
    edit(a, chunk, "");
    edit(b, chunk, `${before.slice(0, 5)}XY${before.slice(5)}`);
    await settle();
    expect([textOf(a, chunk), textOf(b, chunk)]).toEqual(["XY", "XY"]);

    for (const each of [a, b]) edit(each, chunk, "");
    await settle();
    for (const each of [a, b]) {
      expect(textOf(each, chunk)).toBe("");
      expect(each.rejections()).toEqual([]);
      expect(each.pendingCount()).toBe(0);
    }
  });

  it("drop and record a command the server rejects", async () => {
    const { chunk, a } = await setup();
    a.submit({ kind: "textChunk", id: chunk }, "removeRange", { spans: [{ piece: PieceId.generate(), start: 0, end: 1 }] });
    await settle();
    expect(a.pendingCount()).toBe(0);
    expect(a.rejections()).toHaveLength(1);
  });

  it("tell of a rejected operation alone, and not of what took it back or did it again meanwhile", async () => {
    const { server, chunk } = await setup();
    const c = connectClient(server, Actor.user("C"), { latency: 10, grace: 0 });
    const target = { kind: "textChunk", id: chunk };
    const spans = [{ piece: PieceId.generate(), start: 0, end: 1 }];
    const told: string[] = [];
    c.onRejected(({ command }) => told.push(command.kind));
    const write = c.submitFlow([{ target, kind: "writeText", payload: { piece: { id: spans[0]!.piece, text: "C" }, after: null } }]);
    const undo = c.submitFlow([{ target, kind: "removeRange", payload: { spans } }], { reverts: write });
    c.submitFlow([{ target, kind: "restoreRange", payload: { spans } }], { reverts: undo });
    await settle(200);
    expect(told).toEqual(["writeText"]);
    expect([c.rejections().length, c.pendingCount()]).toEqual([1, 0]);
    c.discard(c.rejections()[0]!.id);
    expect(c.layers(target).every(({ source }) => source === undefined)).toBe(true);
  });

  it("send a rejected command again once it is allowed, or discard it", async () => {
    const { server, workspace, chunk, a } = await setup();
    const c = connectClient(server, Actor.user("C"), { latency: 0, grace: 0 });
    const target = { kind: "textChunk", id: chunk };
    const piece = { id: PieceId.generate(), text: "C!" };
    c.submit(target, "writeText", { piece, after: null });
    c.submit(target, "writeText", { piece: { id: PieceId.generate(), text: "?" }, after: null });
    await settle();
    expect(c.rejections().map((rejection) => rejection.target)).toEqual([target, target]);

    a.submit({ kind: "access", id: WorkspaceAccess.of(workspace) }, "grant", { user: "C", role: "editor" });
    await settle();
    const [first, second] = c.rejections();
    c.resend(first!.id);
    c.discard(second!.id);
    expect(c.rejections()).toEqual([]);
    await settle();
    expect(c.rejections()).toEqual([]);
    expect(textOf(a, chunk)).toMatch(/^C!Event Sourcing/);
    expect(a.confirmed(target)).toEqual(a.view(target));
    c.disconnect();
  });

  it("tell where an operation stands, and each rejection once as it arrives", async () => {
    const { server, workspace, chunk, a } = await setup();
    const c = connectClient(server, Actor.user("C"), { latency: 0, grace: 0 });
    const told: string[] = [];
    const stop = c.onRejected((rejection) => told.push(rejection.id));
    const target = { kind: "textChunk", id: chunk };
    const flow = c.submitFlow([{ target, kind: "writeText", payload: { piece: { id: PieceId.generate(), text: "C" }, after: null } }]);
    expect(c.statusOf(flow)).toEqual({ kind: "pending" });
    await settle();
    const status = c.statusOf(flow);
    expect(status.kind).toBe("rejected");
    const rejected = status.kind === "rejected" ? status.rejection.id : undefined;
    expect(told).toEqual([rejected]);
    expect(c.statusOf(rejected!)).toEqual(status);

    a.submit({ kind: "access", id: WorkspaceAccess.of(workspace) }, "grant", { user: "C", role: "editor" });
    await settle();
    c.resend(rejected!);
    expect(c.statusOf(flow)).toEqual({ kind: "pending" });
    await settle();
    expect(c.statusOf(flow)).toEqual({ kind: "done" });
    expect(told).toHaveLength(1);
    stop();
    c.disconnect();
  });

  it("send the rejected commands of a flow again together, in the order they were sent", async () => {
    const { server, workspace, chunk, a } = await setup();
    const c = connectClient(server, Actor.user("C"), { latency: 0, grace: 0 });
    const target = { kind: "textChunk", id: chunk };
    const first = { id: PieceId.generate(), text: "1" };
    const flow = c.submitFlow([
      { target, kind: "writeText", payload: { piece: first, after: null } },
      { target, kind: "writeText", payload: { piece: { id: PieceId.generate(), text: "2" }, after: { piece: first.id, offset: 0 } } },
    ]);
    await settle();
    expect(c.rejections().map((rejection) => rejection.flow)).toEqual([flow, flow]);

    a.submit({ kind: "access", id: WorkspaceAccess.of(workspace) }, "grant", { user: "C", role: "editor" });
    await settle();
    c.resend(c.rejections()[1]!.id);
    expect(c.rejections()).toEqual([]);
    await settle();
    expect(c.rejections()).toEqual([]);
    expect(textOf(a, chunk)).toMatch(/^12Event Sourcing/);
    c.disconnect();
  });

  it("hold a flow predicted, until it is sent or anything else is submitted", async () => {
    const { server, document, a, b } = await setup();
    a.retain({ kind: "document", id: document });
    b.retain({ kind: "document", id: document });
    await settle();
    const before = blocksOf(a, document)!;
    const written = () => server.log().length;
    const count = written();

    const dropped = Annotate.newSection(document, null);
    const first = a.hold(dropped.steps);
    await settle();
    expect(blocksOf(a, document)).toEqual([dropped.embed, ...before]);
    expect(a.statusOf(first)).toEqual({ kind: "held" });
    expect(a.pendingCount()).toBe(0);
    a.drop(first);
    expect(blocksOf(a, document)).toEqual(before);
    expect(a.view({ kind: "document", id: dropped.body })).toBeUndefined();
    await settle();
    expect(written()).toBe(count);

    const added = Annotate.newTextBlock(document, null);
    const flow = a.hold(added.steps);
    a.retain({ kind: "textChunk", id: added.chunk });
    // Long enough for the server to have answered for a text that it does not know.
    await settle(50);
    expect(blocksOf(b, document)).toEqual(before);
    edit(a, added.chunk, "x");
    await settle();
    expect(a.statusOf(flow)).toEqual({ kind: "done" });
    expect(a.rejections()).toEqual([]);
    expect(blocksOf(b, document)).toEqual([added.block, ...before]);
    b.retain({ kind: "textChunk", id: added.chunk });
    await settle();
    expect(textOf(b, added.chunk)).toBe("x");
    edit(b, added.chunk, "xy");
    await settle();
    expect(textOf(a, added.chunk)).toBe("xy");

    const sent = a.hold(Annotate.newTextBlock(document, null).steps);
    a.send(sent);
    expect(a.statusOf(sent)).toEqual({ kind: "pending" });
    a.drop(sent);
    await settle();
    expect(blocksOf(b, document)).toHaveLength(before.length + 2);
  });

  it("read a rejected command on a layer of its own, apart from the view commands build on", async () => {
    const { server, workspace, chunk, a } = await setup();
    a.submit({ kind: "access", id: WorkspaceAccess.of(workspace) }, "grant", { user: "C", role: "viewer" });
    await settle();
    const c = connectClient(server, Actor.user("C"), { latency: 0, grace: 0 });
    const target = { kind: "textChunk", id: chunk };
    c.retain(target);
    await settle();
    const referent = { kind: "referent", id: "r1" };
    c.submitFlow([
      { target: referent, kind: "create", payload: { id: "r1", kind: "topic", label: "R", parent: { kind: "workspace", id: workspace } } },
    ]);
    c.submit(target, "writeText", { piece: { id: PieceId.generate(), text: "C!" }, after: null });
    await settle();
    expect(textOf(c, chunk)).toMatch(/^Event Sourcing/);
    const read = c.read(target)!;
    expect(read.origin).toEqual({ kind: "fresh" });
    const shown = VisibleText.of((read.value as TextChunkState).placement, c.pieceText).map((char) => char.text).join("");
    expect(shown).toMatch(/^C!Event Sourcing/);
    expect(c.layers(target).at(-1)?.source?.layer).toBe("rejected");
    expect(c.read(referent)).toMatchObject({ value: { label: "R" }, origin: { kind: "rejected" } });

    c.discard(c.rejections()[0]!.id);
    expect(c.read(referent)).toBeUndefined();
    c.disconnect();
  });

  it("answer a query with the client's own pending link before the server lists it", async () => {
    const { chunk, a } = await setup();
    const query = { kind: "linksOfChunk", chunk } as const;
    a.watch(query);
    await settle();
    const listed = a.answer(query)!;
    const [first] = VisibleText.of((a.view({ kind: "textChunk", id: chunk }) as TextChunkState).placement, a.pieceText);
    a.setOnline(false);
    const id = "l-own";
    a.submit({ kind: "link", id }, "create", {
      id,
      kind: "refersTo",
      source: { kind: "text", chunk, start: first!.ref, end: first!.ref },
      target: { kind: "document", id: "d" },
    });
    expect(a.answer(query)).toEqual([...listed, id]);
    expect(a.read({ kind: "link", id })?.origin.kind).toBe("pending");
    a.setOnline(true);
  });

  it("tell a stream the server has caught them up with from one they only hold", async () => {
    const { server, chunk } = await setup();
    const c = connectClient(server, Actor.user("A"), { latency: 0, grace: 0 });
    const target = { kind: "textChunk", id: chunk };
    const release = c.retain(target);
    await settle();
    expect(c.read(target)?.origin).toEqual({ kind: "fresh" });
    release();
    await settle();
    expect(c.read(target)?.origin).toEqual({ kind: "cache" });
    // Retained again, it shows what it holds as cached until the server says it has every event.
    c.retain(target);
    expect(c.read(target)?.origin).toEqual({ kind: "cache" });
    await settle();
    expect(c.read(target)?.origin).toEqual({ kind: "fresh" });
    c.disconnect();
  });

  it("keep the last answer of a query after its watch stops, as cached until the server answers it again", async () => {
    const { server, chunk } = await setup();
    const c = connectClient(server, Actor.user("A"), { latency: 0, grace: 0 });
    const query = { kind: "linksOfChunk", chunk } as const;
    expect(c.answerOrigin(query)).toBeUndefined();
    const stop = c.watch(query);
    await settle();
    expect(c.answerOrigin(query)).toEqual({ kind: "fresh" });
    stop();
    await settle();
    expect(c.answer(query)).toHaveLength(1);
    expect(c.answerOrigin(query)).toEqual({ kind: "cache" });
    c.watch(query);
    expect(c.answerOrigin(query)).toEqual({ kind: "cache" });
    await settle();
    expect(c.answerOrigin(query)).toEqual({ kind: "fresh" });
    c.disconnect();
  });

  it("discard the rejected commands of a flow together", async () => {
    const { server, chunk } = await setup();
    const c = connectClient(server, Actor.user("C"), { latency: 0, grace: 0 });
    const target = { kind: "textChunk", id: chunk };
    const step = () => ({ target, kind: "writeText", payload: { piece: { id: PieceId.generate(), text: "!" }, after: null } });
    c.submitFlow([step(), step()]);
    c.submit(target, "writeText", step().payload);
    await settle();
    expect(c.rejections()).toHaveLength(3);
    c.discard(c.rejections()[0]!.id);
    expect(c.rejections().map((rejection) => rejection.flow)).toEqual([undefined]);
    c.disconnect();
  });
});

describe("the listeners of a client session", () => {
  it("are told once of what arrives together, with every stream of it", async () => {
    const { chunk, a, b } = await setup();
    const told: ReadonlySet<Part>[] = [];
    const stream = `textChunk:${chunk}`;
    b.setOnline(false);
    for (const text of ["1", "2", "3"]) edit(a, chunk, `${textOf(a, chunk)}${text}`);
    await settle();
    b.subscribe((changed) => told.push(changed));
    b.setOnline(true);
    await settle();
    expect(textOf(b, chunk)).toMatch(/123$/);
    expect(told.filter((changed) => changed.has(stream))).toHaveLength(1);
  });

  it("are told at once of what the user does", async () => {
    const { chunk, a } = await setup();
    const told: ReadonlySet<Part>[] = [];
    a.subscribe((changed) => told.push(changed));
    edit(a, chunk, `${textOf(a, chunk)}!`);
    expect(told).toHaveLength(1);
    expect([...told[0]!]).toEqual(expect.arrayContaining([`textChunk:${chunk}`, Part.status]));
  });
});

describe("a client session on a connection to the worker", () => {
  it("asks for many streams in order, in requests of 50, and holds them while offline", async () => {
    const sent: string[][] = [];
    const socket: Socket = { send: () => {}, close: () => {}, onopen: null, onclose: null, onmessage: null };
    const server = createWorkerServer({
      fetch: async (path, init) => {
        const { topics } = JSON.parse(init?.body as string) as { topics: string[] };
        if (path === "/subscribe") sent.push(topics);
        return Response.json(topics.map((topic) => ({ topic, read: { kind: "unreadable" } })));
      },
      open: () => socket,
    });
    const session = connectClient(server, Actor.user("A"));
    socket.onopen!();
    const streams = Array.from({ length: 120 }, (_, index) => `referent:${index}`);
    session.setOnline(false);
    for (const stream of streams) session.retain({ kind: "referent", id: stream.slice("referent:".length) });
    await settle();
    expect(sent).toEqual([]);

    session.setOnline(true);
    await settle();
    expect(sent.map((topics) => topics.length)).toEqual([50, 50, 20]);
    expect(sent.flat()).toEqual(streams);
    session.disconnect();
  });
});
