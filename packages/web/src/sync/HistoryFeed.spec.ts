import { afterEach, describe, expect, it, vi } from "vitest";

import { PieceId, ReferentId, type DocumentId, type TextChunkId } from "@/core/domain/id";
import { startLocalServer } from "@/server/LocalServer";
import { Actor } from "@/shared/core/es/Actor";
import type { Target } from "@/shared/core/es/runtime/Command";
import { Annotate } from "@/web/notes/Annotate";
import { settle, useVirtualTime } from "@/web/virtualTime";

import { connectClient, type ClientSession } from "./ClientSession";
import { createHistoryFeed, historyPageSize, type HistoryFeed } from "./HistoryFeed";
import { seedNote } from "./seed";

useVirtualTime();

const annotate = (session: ClientSession, chunk: TextChunkId, piece: PieceId, referent: ReferentId): Target => {
  const place = { piece, offset: 0 };
  const step = Annotate.toExisting({ chunk, start: place, end: place, text: "E" }, referent)[0]!;
  session.submitFlow([step]);
  return step.target;
};

const write = (session: ClientSession, chunk: TextChunkId) =>
  session.submit({ kind: "textChunk", id: chunk }, "writeText", { piece: { id: PieceId.generate(), text: "ES" }, after: null });

const closing: (() => void)[] = [];
afterEach(() => {
  for (const close of closing.splice(0)) close();
});

const setup = async () => {
  const server = startLocalServer();
  const { document, chunk, stored } = seedNote(server, "A", { B: "editor" });
  await stored;
  const [a, b] = ["A", "B"].map((name) => connectClient(server, Actor.user(name), { latency: 0, grace: 0 })) as [ClientSession, ClientSession];
  const requests = vi.spyOn(server, "history");
  const open = async (session = a): Promise<HistoryFeed> => {
    const feed = createHistoryFeed({ session, document, onChange: () => {} });
    closing.push(feed.close);
    await settle();
    return feed;
  };
  const whole = async (of: DocumentId = document) => (await server.history({ document: of, limit: 100 }, a.actor))!.entries;
  closing.push(() => {
    for (const session of [a, b]) session.disconnect();
    server.stop();
  });
  return { document, chunk, a, b, requests, open, whole };
};

describe("the feed of a history", () => {
  it("follows the edits of this client and of others without asking again", async () => {
    const { chunk, a, b, requests, open, whole } = await setup();
    const feed = await open();
    expect(feed.entries()).toHaveLength(1);
    write(a, chunk);
    await settle();
    write(b, chunk);
    await settle();
    write(b, chunk);
    await settle();
    write(a, chunk);
    await settle();
    expect(requests).toHaveBeenCalledTimes(1);
    expect(feed.entries()).toHaveLength(3);
    expect(feed.entries()).toEqual(await whole());
  });

  it("has a text block that someone else adds, and what is written in it later", async () => {
    const { document, b, open, whole } = await setup();
    const feed = await open();
    b.retain({ kind: "document", id: document });
    await settle();
    const added = Annotate.newTextBlock(document, null);
    b.submitFlow(added.steps);
    write(b, added.chunk);
    await settle(60);
    write(b, added.chunk);
    await settle(60);
    expect(feed.entries()).toEqual(await whole());
    expect(feed.entries()[0]!.changes.map(({ stream }) => stream)).toContain(`textChunk:${added.chunk}`);
  });

  it("has what is written in a text only for as long as the document has it", async () => {
    const { document, a, b, open, whole } = await setup();
    a.retain({ kind: "document", id: document });
    await settle();
    const [text, section] = [Annotate.newTextBlock(document, null), Annotate.newSection(document, null)];
    a.submitFlow([...text.steps, ...section.steps]);
    a.retain({ kind: "textChunk", id: text.chunk });
    a.retain({ kind: "document", id: section.body });
    await settle();
    const feed = await open();
    const held = { id: text.block, kind: "text", chunk: text.chunk };
    const move = (from: DocumentId, to: DocumentId) => a.submitFlow([
      { target: { kind: "document", id: to }, kind: "moveBlockIn", payload: { block: held, previous: [], from } },
      { target: { kind: "document", id: from }, kind: "moveBlockOut", payload: { block: text.block, to } },
    ]);
    const has = () => feed.entries()[0]!.changes.some(({ stream }) => stream === `textChunk:${text.chunk}`);
    for (const [from, to] of [[document, section.body], [section.body, document]] as const) {
      await settle(11 * 60_000);
      move(from, to);
      await settle(11 * 60_000);
      write(b, text.chunk);
      await settle();
      expect(has()).toBe(to === document);
      expect(feed.entries()).toEqual(await whole());
    }
    expect(a.rejections()).toEqual([]);
  });

  it("has the annotations that this client and others add and delete, on a text that was there or came later", async () => {
    const { document, chunk, a, b, open, whole } = await setup();
    const piece = PieceId.generate();
    a.submit({ kind: "textChunk", id: chunk }, "writeText", { piece: { id: piece, text: "ES" }, after: null });
    await settle();
    const feed = await open();
    const links: Target[] = [];
    for (const session of [a, b]) {
      links.push(annotate(session, chunk, piece, ReferentId.generate()));
      await settle(60);
    }
    for (const link of links) b.submit(link, "delete", {});
    await settle(60);
    expect(feed.entries()).toEqual(await whole());
    const streams = feed.entries().flatMap(({ changes }) => changes.map(({ stream }) => stream));
    expect(streams).toEqual(expect.arrayContaining(links.map(({ id }) => `link:${id}`)));

    const added = Annotate.newTextBlock(document, null);
    a.submitFlow(added.steps);
    const later = PieceId.generate();
    a.submit({ kind: "textChunk", id: added.chunk }, "writeText", { piece: { id: later, text: "ES" }, after: null });
    const link = annotate(a, added.chunk, later, ReferentId.generate());
    await settle(60);
    expect(feed.entries()).toEqual(await whole());
    expect(feed.entries()[0]!.changes.map(({ stream }) => stream)).toContain(`link:${link.id}`);
  });

  it("tells that it could not be read, and has what was missed once it is online again", async () => {
    const { chunk, a, b, open, whole } = await setup();
    a.setOnline(false);
    const feed = await open();
    expect(feed.status()).toBe("failed");
    write(b, chunk);
    await settle();
    a.setOnline(true);
    await settle();
    feed.retry();
    await settle();
    expect(feed.status()).toBe("read");
    expect(feed.entries()).toEqual(await whole());
  });

  it("reads the latest again when only a state came, in place of the events", async () => {
    const { document, chunk, a, b, requests, whole } = await setup();
    let arrive: Parameters<ClientSession["onArrival"]>[0] = () => {};
    const session: ClientSession = {
      ...a,
      onArrival: (listener) => {
        arrive = listener;
        return () => {};
      },
    };
    const feed = createHistoryFeed({ session, document, onChange: () => {} });
    closing.push(feed.close);
    await settle();
    write(b, chunk);
    await settle();
    expect(feed.entries()).toHaveLength(1);
    const stream = `textChunk:${chunk}` as const;
    arrive({ stream, revision: 3, events: [] });
    await settle();
    expect(requests).toHaveBeenCalledTimes(2);
    expect(feed.entries()).toEqual(await whole());
    arrive({ stream, revision: 3, events: [] });
    await settle();
    expect(requests.mock.calls.filter(([{ limit }]) => limit === historyPageSize)).toHaveLength(2);
  });

  it("reads older entries on request, and keeps following the latest", async () => {
    const { chunk, a, b, open, whole } = await setup();
    for (let turn = 0; turn < historyPageSize; turn++) {
      write(turn % 2 === 0 ? b : a, chunk);
      await settle(5);
    }
    const feed = await open();
    expect(feed.entries()).toHaveLength(historyPageSize);
    expect(feed.hasMore()).toBe(true);
    write(b, chunk);
    await settle();
    feed.more();
    await settle();
    expect(feed.hasMore()).toBe(false);
    expect(feed.entries()).toEqual(await whole());
  });
});
