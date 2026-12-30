import { runInDurableObject } from "cloudflare:test";
import { expect, it } from "vitest";

import { aggregates, stateVersion } from "@/core/app/common/aggregates";
import { AccessId, WorkspaceAccess } from "@/core/authz/Access";
import { BlockId, Details, LinkId, PieceId, ReferentId, TextChunkId, WorkspaceId, type DocumentId } from "@/core/domain/id";
import type { HistoryPage } from "@/core/domain/readModel/History";
import type { PastBody } from "@/core/domain/readModel/PastBody";
import type { Actor } from "@/shared/core/es/Actor";
import { DomainEvent } from "@/shared/core/es/DomainEvent";
import { targetOf, type Target } from "@/shared/core/es/runtime/Command";
import { uuidv7 } from "@/shared/fn/uuidv7";

import { createSqliteEventStore } from "./SqliteEventStore";
import { alice, bob, eventually, request, send, stubOf } from "./testing";

const run = async (actor: Actor, target: Target, kind: string, payload: unknown) => {
  const result = await send(actor, target, kind, payload);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
};

const ask = (user: string, body: unknown, path = "/history") =>
  request(path, { method: "POST", headers: { "Development-User": user }, body: JSON.stringify(body) });

const read = async (user: string, body: unknown) => await (await ask(user, body)).json() as HistoryPage;

const readPast = async (user: string, body: unknown) => await (await ask(user, body, "/history/body")).json() as PastBody;

/** The order of what is stored in one millisecond is not told between streams. */
const nextMoment = () => new Promise<void>((resolve) => setTimeout(resolve, 2));

/**
 * Alice writes a memo with the text chunk `s` and an embedded section, then bob edits `s`, then alice adds `t`, which
 * she gives an access that bob does not hold.
 */
const setup = async () => {
  const workspace = { kind: "workspace", id: WorkspaceId.generate() };
  const newBody = async (kind: "memo" | "section", parent: Target) => {
    const referent = ReferentId.generate();
    const document = { kind: "document", id: Details.of(referent) };
    await run(alice, { kind: "referent", id: referent }, "create", { id: referent, kind, parent });
    await run(alice, document, "create", { id: document.id });
    return { referent, document };
  };
  const newText = async (document: { id: DocumentId }) => {
    const chunk = { kind: "textChunk", id: TextChunkId.generate() };
    const block = { id: BlockId.generate(), kind: "text", chunk: chunk.id };
    await run(alice, chunk, "create", { id: chunk.id, document: document.id });
    await run(alice, { kind: "document", id: document.id }, "addBlock", { block, after: null });
    return chunk;
  };
  const write = async (actor: Actor, chunk: Target) => {
    const piece = PieceId.generate();
    await run(actor, chunk, "writeText", { piece: { id: piece, text: "ES" }, after: null });
    return piece;
  };

  await run(alice, workspace, "create", { id: workspace.id, name: "Learning" });
  await run(alice, { kind: "access", id: WorkspaceAccess.of(workspace.id) }, "grant", { user: "bob", role: "editor" });
  const memo = await newBody("memo", workspace);
  const s = await newText(memo.document);
  const piece = await write(alice, s);
  const section = await newBody("section", memo.document);
  await run(alice, memo.document, "addBlock", { block: { id: BlockId.generate(), kind: "embed", referent: section.referent }, after: null });
  await write(alice, await newText(section.document));
  await nextMoment();
  await write(bob, s);
  await nextMoment();
  const t = await newText(memo.document);
  await write(alice, t);
  const apart = { kind: "access", id: AccessId.generate() };
  await run(alice, apart, "create", { workspace: workspace.id, owner: "alice" });
  await run(alice, { kind: "assignment", id: t.id }, "assign", { access: apart.id });

  const names = new Map<string, string>([[memo.document.id, "memo"], [s.id, "s"], [t.id, "t"]]);
  /** Such as `bob: s 3-3`. */
  const briefly = (page: HistoryPage | undefined) => page?.entries.map(({ actor, changes }) => {
    const each = changes.map(({ stream, from, to }) => `${names.get(targetOf(stream).id)} ${from}-${to}`);
    return `${(actor as { id: string }).id}: ${each.sort().join(", ")}`;
  });
  /** Such as `s 2`, by how many characters show, or `t ?` for a text chunk that is missing. */
  const outline = (past: PastBody | undefined) => past?.blocks.map((block) => {
    if (block.kind === "embed") return "section";
    const shown = past.chunks[block.chunk]?.placement.map(({ span }) => past.pieces[span.piece]!.slice(span.start, span.end)).join("");
    return `${names.get(block.chunk)} ${shown?.length ?? "?"}`;
  });
  return { document: memo.document.id, s, piece, workspace, briefly, outline };
};

/**
 * Alice annotates the text of a memo, by the link `open` and by `shut`, which she gives an access that bob does not
 * hold, then deletes `open`.
 */
const annotated = async () => {
  const { document, s, piece, workspace } = await setup();
  const annotate = async () => {
    const [topic, link] = [ReferentId.generate(), LinkId.generate()];
    const source = { kind: "text", chunk: s.id, start: { piece, offset: 0 }, end: { piece, offset: 1 } };
    await run(alice, { kind: "referent", id: topic }, "create", { id: topic, kind: "topic", label: "ES", parent: workspace });
    await run(alice, { kind: "link", id: link }, "create", { id: link, kind: "refersTo", source, target: { kind: "referent", id: topic } });
    return link;
  };
  const before = Date.now();
  await nextMoment();
  const shut = await annotate();
  const apart = { kind: "access", id: AccessId.generate() };
  await run(alice, apart, "create", { workspace: workspace.id, owner: "alice" });
  await run(alice, { kind: "assignment", id: shut }, "assign", { access: apart.id });
  const open = await annotate();
  const during = Date.now();
  await nextMoment();
  await run(alice, { kind: "link", id: open }, "delete", {});
  return { document, open, shut, times: [before, during, Date.now()] };
};

const linkChanges = (page: HistoryPage | undefined) =>
  page?.entries.flatMap(({ changes }) => changes).filter(({ stream }) => stream.startsWith("link:"));

const all = ["alice: memo 4-4, t 1-2", "bob: s 3-3", "alice: memo 1-3, s 1-2"];

/** After each of `all`. */
const past = [["t 2", "section", "s 4"], ["section", "s 4"], ["section", "s 2"]];

it("answers the changes of the body by actor, without those in an embedded section", async () => {
  const { document, briefly } = await setup();
  await eventually(async () => expect(briefly(await read("alice", { document, limit: 10 }))).toEqual(all));
  const first = await read("alice", { document, limit: 2 });
  expect(briefly(first)).toEqual(all.slice(0, 2));
  expect(briefly(await read("alice", { document, limit: 2, before: first.next }))).toEqual(all.slice(2));
});

it("leaves out a text chunk that the reader may not read, and answers 404 for such a document", async () => {
  const { document, briefly } = await setup();
  await eventually(async () =>
    expect(briefly(await read("bob", { document, limit: 10 }))).toEqual(["alice: memo 4-4", ...all.slice(1)]));
  expect((await ask("carol", { document, limit: 10 })).status).toBe(404);
});

it("reads a stream to its start over several pages of events", async () => {
  const { document, s, briefly, outline } = await setup();
  const placed = { from: { piece: "p", offset: 0 }, to: { piece: "p", offset: 0 }, target: "t", after: null };
  await runInDurableObject(stubOf("AGGREGATE", s.id), async (_, { storage }) => {
    const store = createSqliteEventStore({ storage, aggregates, stateVersion });
    // An event that changes no state, so that any number of them can follow.
    await store.append(`textChunk:${s.id}`, 3, Array.from({ length: 1200 }, () => ({
      kind: "moveOutBegun", payload: placed,
      metadata: { id: DomainEvent.Id.from(uuidv7()), timestamp: DomainEvent.Timestamp.from(Date.now()), actor: bob },
    })));
  });
  await eventually(async () => expect(briefly(await read("alice", { document, limit: 10 })))
    .toEqual(["bob: s 4-1203", ...all]));
  expect(outline(await readPast("alice", { document, at: Date.now() }))).toEqual(past[0]);
});

it("shows the body as it was after each entry", async () => {
  const { document, outline } = await setup();
  await eventually(async () => {
    const { entries } = await read("alice", { document, limit: 10 });
    const bodies = await Promise.all(entries.map(({ ended }) => readPast("alice", { document, at: ended })));
    expect(bodies.map(outline)).toEqual(past);
  });
});

it("misses the past of a text chunk that the reader may not read, and answers 404 for such a document", async () => {
  const { document, outline } = await setup();
  await eventually(async () =>
    expect(outline(await readPast("bob", { document, at: Date.now() }))).toEqual(["t ?", ...past[0]!.slice(1)]));
  expect((await ask("carol", { document, at: Date.now() }, "/history/body")).status).toBe(404);
});

it("has the annotations on its texts, each while it was there and only for who may read it", async () => {
  const { document, open, shut, times } = await annotated();
  const all = async (user: string) => {
    const bodies = await Promise.all(times.map((at) => readPast(user, { document, at })));
    return {
      links: bodies.map((past) => past.links.map(({ id }) => id)),
      changes: linkChanges(await read(user, { document, limit: 10 })),
    };
  };
  const ofOpen = { stream: `link:${open}`, from: 1, to: 2 };
  await eventually(async () => {
    expect(await all("bob")).toEqual({ links: [[], [open], []], changes: [ofOpen] });
    const { links, changes } = await all("alice");
    expect(links).toEqual([[], expect.arrayContaining([open, shut]), [shut]]);
    expect(changes).toEqual([ofOpen, { stream: `link:${shut}`, from: 1, to: 1 }]);
  });
});

it("refuses a request that is malformed or asks for too much", async () => {
  const document = uuidv7();
  for (const body of [{ limit: 1 }, { document, limit: 0 }, { document, limit: 101 }, { document: "1", limit: 1 }, { document, limit: 1, before: { a: "1" } }]) {
    expect((await ask("alice", body)).status).toBe(400);
  }
  for (const body of [{ document }, { document: "1", at: 1 }, { document, at: "1" }]) {
    expect((await ask("alice", body, "/history/body")).status).toBe(400);
  }
});
