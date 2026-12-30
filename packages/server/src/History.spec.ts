import { describe, expect, it } from "vitest";

import { AccessId, WorkspaceAccess } from "@/core/authz/Access";
import { BlockId, Details, LinkId, PieceId, ReferentId, TextChunkId, WorkspaceId, type DocumentId } from "@/core/domain/id";
import type { HistoryPage } from "@/core/domain/readModel/History";
import type { PastBody } from "@/core/domain/readModel/PastBody";
import { Actor } from "@/shared/core/es/Actor";
import { Command, targetOf, type Target } from "@/shared/core/es/runtime/Command";

import { startLocalServer } from "./LocalServer";

const [alice, bob, carol] = [Actor.user("alice"), Actor.user("bob"), Actor.user("carol")];
const server = startLocalServer();

const run = async (actor: Actor, target: Target, kind: string, payload: unknown) => {
  const result = await server.dispatch(target, Command.create(kind, payload), actor);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
};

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

describe("the history that the server in memory answers", () => {
  it("has the changes of the body by actor, without those in an embedded section", async () => {
    const { document, briefly } = await setup();
    const first = await server.history({ document, limit: 2 }, alice);
    expect(briefly(first)).toEqual(all.slice(0, 2));
    expect(briefly(await server.history({ document, limit: 2, before: first!.next }, alice))).toEqual(all.slice(2));
  });

  it("leaves out a text chunk that the reader may not read, and answers nothing of such a document", async () => {
    const { document, briefly } = await setup();
    expect(briefly(await server.history({ document, limit: 10 }, bob))).toEqual(["alice: memo 4-4", ...all.slice(1)]);
    expect(await server.history({ document, limit: 10 }, carol)).toBeUndefined();
  });

  it("shows the body as it was after each entry", async () => {
    const { document, outline } = await setup();
    const { entries } = (await server.history({ document, limit: 10 }, alice))!;
    const bodies = await Promise.all(entries.map(({ ended }) => server.pastBody({ document, at: ended }, alice)));
    expect(bodies.map(outline)).toEqual(past);
  });

  it("misses the past of a text chunk that the reader may not read, and answers nothing of such a document", async () => {
    const { document, outline } = await setup();
    expect(outline(await server.pastBody({ document, at: Date.now() }, bob))).toEqual(["t ?", ...past[0]!.slice(1)]);
    expect(await server.pastBody({ document, at: Date.now() }, carol)).toBeUndefined();
  });

  it("has the annotations on its texts, each while it was there and only for who may read it", async () => {
    const { document, open, shut, times } = await annotated();
    const read = async (actor: Actor) => {
      const bodies = await Promise.all(times.map((at) => server.pastBody({ document, at }, actor)));
      return {
        links: bodies.map((past) => past!.links.map(({ id }) => id)),
        changes: linkChanges(await server.history({ document, limit: 10 }, actor)),
      };
    };
    const ofOpen = { stream: `link:${open}`, from: 1, to: 2 };
    expect(await read(bob)).toEqual({ links: [[], [open], []], changes: [ofOpen] });
    const { links, changes } = await read(alice);
    expect(links).toEqual([[], expect.arrayContaining([open, shut]), [shut]]);
    expect(changes).toEqual([ofOpen, { stream: `link:${shut}`, from: 1, to: 1 }]);
  });
});
