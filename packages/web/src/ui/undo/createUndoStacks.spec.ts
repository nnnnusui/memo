import { describe, expect, it } from "vitest";

import { WorkspaceAccess } from "@/core/authz/Access";
import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import { AliasId, type DocumentId, PieceId, type ReferentId, type TextChunkId } from "@/core/domain/id";
import type { Block, DocumentState } from "@/core/domain/model/Document";
import type { LinkState } from "@/core/domain/model/Link";
import type { ReferentState } from "@/core/domain/model/Referent";
import { startLocalServer } from "@/server/LocalServer";
import { Actor } from "@/shared/core/es/Actor";
import type { Target } from "@/shared/core/es/runtime/Command";
import { Annotate, type Step } from "@/web/notes/Annotate";
import { Moving } from "@/web/notes/Moving";
import { Nesting, type BlockAt } from "@/web/notes/Nesting";
import type { Views } from "@/web/notes/Referents";
import { Restoring } from "@/web/notes/Restoring";
import { connectClient, type ClientSession } from "@/web/sync/ClientSession";
import { seedNote } from "@/web/sync/seed";
import { VisibleText } from "@/web/text/VisibleText";
import { settle, useVirtualTime } from "@/web/virtualTime";

import { createUndoStacks, type Undo } from "./createUndoStacks";
import { clearUndoStorage, createUndoStorage } from "./undoStorage";

useVirtualTime();

const charsOf = (views: Views, chunk: TextChunkId) => {
  const state = views.view({ kind: "textChunk", id: chunk }) as TextChunkState | undefined;
  return state ? VisibleText.of(state.placement, views.pieceText) : [];
};
const textOf = (views: Views, chunk: TextChunkId) => charsOf(views, chunk).map(({ text }) => text).join("");

const edit = (session: ClientSession, chunk: TextChunkId, next: string, to: Pick<ClientSession, "submitFlow"> = session) =>
  to.submitFlow(VisibleText.diff(charsOf(session, chunk), next, PieceId.generate)
    .map((command) => ({ target: { kind: "textChunk", id: chunk }, ...command })));

const spanOf = (session: ClientSession, chunk: TextChunkId, start: number, end: number) => {
  const chars = charsOf(session, chunk);
  return { chunk, start: chars[start]!.ref, end: chars[end]!.ref, text: chars.slice(start, end + 1).map(({ text }) => text).join("") };
};

const memoryStorage = () => {
  const kept = new Map<string, string>();
  return {
    kept,
    get length() {
      return kept.size;
    },
    key: (index: number) => [...kept.keys()][index] ?? null,
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  };
};

/** A text block of its own for the test, empty and read by both clients. */
const setup = async () => {
  const server = startLocalServer();
  const { workspace, memo, document, stored } = seedNote(server, "A", { B: "editor" });
  await stored;
  const connect = (name: string) => connectClient(server, Actor.user(name), { latency: 0, grace: 0 });
  const [a, b] = [connect("A"), connect("B")];
  for (const session of [a, b]) session.retain({ kind: "document", id: document });
  await settle();
  const { chunk, block, steps } = Annotate.newTextBlock(document, null);
  a.submitFlow(steps);
  await settle();
  for (const session of [a, b]) session.retain({ kind: "textChunk", id: chunk });
  await settle();
  const blocks = (views: Views = a) => (views.view({ kind: "document", id: document }) as DocumentState).blocks;
  const undo = createUndoStacks(a).of(memo);
  return { server, connect, workspace, memo, document, chunk, block, a, b, blocks, undo };
};

const back = (undo: Undo) => undo.apply("back", 1).operations.length;
const forward = (undo: Undo) => undo.apply("forward", 1).operations.length;
const isDeleted = (session: ClientSession, target: Target) => (session.view(target) as { deleted: boolean } | undefined)?.deleted;

describe("undoing and redoing", () => {
  it("keeps what another client typed inside the text taken back", async () => {
    const { chunk, a, b, undo } = await setup();
    edit(a, chunk, "abcd", undo);
    await settle();
    edit(b, chunk, "abXcd");
    await settle();
    expect(back(undo)).toBe(1);
    await settle();
    expect([textOf(a, chunk), textOf(b, chunk)]).toEqual(["X", "X"]);
    expect(forward(undo)).toBe(1);
    await settle();
    expect([textOf(a, chunk), textOf(b, chunk)]).toEqual(["abXcd", "abXcd"]);
  });

  it("keeps what another client typed in a text as it was removed", async () => {
    const { chunk, a, b, undo } = await setup();
    edit(a, chunk, "abcd");
    await settle();
    edit(b, chunk, "abXcd");
    edit(a, chunk, "", undo);
    await settle();
    expect(textOf(b, chunk)).toBe("X");
    back(undo);
    await settle();
    expect([textOf(a, chunk), textOf(b, chunk)]).toEqual(["abXcd", "abXcd"]);
  });

  it("brings a text and its annotation back under their IDs", async () => {
    const { workspace, chunk, a, undo } = await setup();
    edit(a, chunk, "abcd", undo);
    const [written] = charsOf(a, chunk);
    const steps = Annotate.toNewTopic(spanOf(a, chunk, 0, 1), workspace);
    undo.submitFlow(steps);
    const [topic, link] = [steps[0]!.target, steps.at(-1)!.target];
    expect([back(undo), back(undo), back(undo)]).toEqual([1, 1, 0]);
    await settle();
    expect([textOf(a, chunk), isDeleted(a, topic), isDeleted(a, link)]).toEqual(["", true, true]);
    expect([forward(undo), forward(undo), forward(undo)]).toEqual([1, 1, 0]);
    await settle();
    expect([isDeleted(a, topic), isDeleted(a, link), charsOf(a, chunk)[0]?.ref]).toEqual([false, false, written?.ref]);
    expect(a.rejections()).toEqual([]);
  });

  it("leaves the name that another client gave since, and goes on to what was done before", async () => {
    const { workspace, chunk, a, b, undo } = await setup();
    edit(a, chunk, "ab", undo);
    const { referent, steps } = Annotate.referentWithDetails("topic", "old", { kind: "workspace", id: workspace });
    a.submitFlow(steps);
    const target = { kind: "referent", id: referent };
    await settle();
    for (const session of [a, b]) session.retain(target);
    await settle();
    undo.submitFlow([{ target, kind: "rename", payload: { label: "mine" } }]);
    await settle();
    b.submit(target, "rename", { label: "theirs" });
    await settle();
    expect(back(undo)).toBe(1);
    await settle();
    expect([(a.view(target) as ReferentState).label, textOf(a, chunk)]).toEqual(["theirs", ""]);
  });

  it("brings a section back with its text before the server has answered that it is gone", async () => {
    const { document, a, undo, blocks } = await setup();
    const { section, chunk, embed, steps } = Annotate.newSection(document, null);
    undo.submitFlow(steps);
    edit(a, chunk, "in it");
    await settle();
    a.retain({ kind: "referent", id: section });
    await settle();
    undo.submitFlow(Nesting.remove(a, { document, block: embed, section: undefined }));
    expect(blocks().some(({ id }) => id === embed)).toBe(false);
    back(undo);
    await settle(200);
    expect(blocks()[0]?.id).toBe(embed);
    expect([isDeleted(a, { kind: "referent", id: section }), textOf(a, chunk)]).toEqual([false, "in it"]);
  });

  it("works offline, and sends it all once online", async () => {
    const { chunk, a, b, undo } = await setup();
    a.setOnline(false);
    edit(a, chunk, "abc", undo);
    const shown = [textOf(a, chunk)];
    for (const go of [back, forward, back]) {
      go(undo);
      shown.push(textOf(a, chunk));
    }
    expect(shown).toEqual(["abc", "", "abc", ""]);
    a.setOnline(true);
    await settle(200);
    expect([textOf(a, chunk), textOf(b, chunk), a.pendingCount(), a.rejections()]).toEqual(["", "", 0, []]);
  });

  it("takes back what was held, and not what was dropped", async () => {
    const { document, blocks, undo } = await setup();
    const before = blocks();
    const dropped = undo.hold(Annotate.newTextBlock(document, null).steps);
    undo.drop(dropped);
    expect(undo.plan("back", 1).operations).toEqual([]);
    undo.hold(Annotate.newTextBlock(document, null).steps);
    expect(blocks()).toHaveLength(before.length + 1);
    back(undo);
    await settle();
    expect(blocks()).toEqual(before);
  });

  it("passes over a rejected operation", async () => {
    const { connect, server, workspace, memo, chunk, a } = await setup();
    const c = connect("C");
    a.submit({ kind: "access", id: WorkspaceAccess.of(workspace) }, "grant", { user: "C", role: "editor" });
    await settle();
    c.retain({ kind: "textChunk", id: chunk });
    await settle();
    const undo = createUndoStacks(c).of(memo);
    edit(c, chunk, "a", undo);
    await settle();
    a.submit({ kind: "access", id: WorkspaceAccess.of(workspace) }, "grant", { user: "C", role: "viewer" });
    await settle();
    edit(c, chunk, "ab", undo);
    await settle();
    expect(c.rejections()).toHaveLength(1);
    a.submit({ kind: "access", id: WorkspaceAccess.of(workspace) }, "grant", { user: "C", role: "editor" });
    await settle();
    expect(back(undo)).toBe(1);
    await settle();
    expect([textOf(a, chunk), c.rejections().length]).toEqual(["", 1]);
    server.stop();
  });

  it("takes an untouched topic back with its annotation, and only the annotation once anything is done to the topic", async () => {
    const touched = async (touch: (p: Awaited<ReturnType<typeof setup>>, topic: ReferentId, details: TextChunkId) => void) => {
      const all = await setup();
      const { workspace, chunk, a, undo } = all;
      edit(a, chunk, "abcd");
      const steps = Annotate.toNewTopic(spanOf(a, chunk, 0, 1), workspace);
      undo.submitFlow(steps);
      await settle();
      for (const { target } of steps) a.retain(target);
      const topic = steps[0]!.target;
      for (const kind of ["linksTo", "linksFrom"] as const) a.watch({ kind, id: topic.id });
      a.watch({ kind: "linksLabeled", relation: topic.id });
      await settle();
      touch(all, topic.id as ReferentId, steps.find(({ target }) => target.kind === "textChunk")!.target.id as TextChunkId);
      await settle();
      expect(back(undo)).toBe(1);
      await settle();
      expect(isDeleted(a, steps.at(-1)!.target)).toBe(true);
      return !isDeleted(a, topic);
    };
    expect(await touched(() => {})).toBe(false);
    expect(await touched(({ a }, _, details) => void edit(a, details, "x"))).toBe(true);
    expect(await touched(({ a, chunk }, topic) => void a.submitFlow(Annotate.toExisting(spanOf(a, chunk, 2, 3), topic)))).toBe(true);
    expect(await touched(({ b }, topic) =>
      void b.submit({ kind: "referent", id: topic }, "addAlias", { alias: AliasId.generate(), text: "X" }))).toBe(true);
  });

  it("keeps a relation that came into use marked as one", async () => {
    const { workspace, a, undo } = await setup();
    const [relation, one, other] = ["r", "s", "t"].map((label) => Annotate.referentWithDetails("topic", label, { kind: "workspace", id: workspace }));
    a.submitFlow([...relation!.steps, ...one!.steps, ...other!.steps]);
    undo.submitFlow([Annotate.markAsRelation(relation!.referent)]);
    a.submitFlow([Annotate.relate(one!.referent, relation!.referent, other!.referent)]);
    expect(back(undo)).toBe(0);
  });

  it("has the events name the flow that they take back, which gives the tree of what was done", async () => {
    const { server, chunk, a, undo } = await setup();
    const flows: Record<string, string> = {};
    const append = (text: string) => () => {
      flows[text] = edit(a, chunk, textOf(a, chunk) + text, undo);
    };
    const begun = server.log().length;
    const [goBack, goForward] = [() => back(undo), () => forward(undo)];
    for (const act of [append("A"), append("B"), append("C"), goBack, goBack, append("D"), goBack, goForward, append("E")]) {
      act();
      // The ID of a command has its time in milliseconds.
      await settle(1);
    }
    await settle(200);
    expect(textOf(a, chunk)).toBe("ADE");

    const sent = server.log().slice(begun).filter(({ metadata }) => metadata.actor?.kind === "user")
      .sort((x, y) => (x.metadata.causationId! < y.metadata.causationId! ? -1 : 1));
    type Node = { flow: string; on: Node | undefined };
    const nodes = new Map<string, Node>();
    // By the flow that a later one may name: where that one goes back to.
    const before = new Map<string, Node | undefined>();
    let now: Node | undefined;
    for (const { metadata: { correlationId, reverts } } of sent) {
      const flow = correlationId!;
      before.set(flow, now);
      if (reverts === undefined) {
        now = { flow, on: now };
        nodes.set(flow, now);
      } else {
        now = before.get(reverts);
      }
    }
    const nameOf = (flow: string | undefined) => Object.keys(flows).find((name) => flows[name] === flow);
    expect(Object.fromEntries([...nodes].map(([flow, { on }]) => [nameOf(flow), nameOf(on?.flow)])))
      .toEqual({ A: undefined, B: "A", C: "B", D: "A", E: "D" });
  });

  it("plans several without changing anything, over accepted, waiting and rejected operations", async () => {
    const { server, chunk, a, undo } = await setup();
    edit(a, chunk, "a", undo);
    edit(a, chunk, "ab", undo);
    await settle();
    undo.submitFlow([{ target: { kind: "textChunk", id: chunk }, kind: "writeText", payload: { piece: { id: PieceId.generate(), text: "!" }, after: { piece: PieceId.generate(), offset: 0 } } }]);
    a.setOnline(false);
    edit(a, chunk, "abc", undo);
    const [logged, pending] = [server.log().length, a.pendingCount()];
    const plan = undo.plan("back", 3);
    expect([plan.operations.length, textOf(plan.views, chunk)]).toEqual([3, ""]);
    expect([textOf(a, chunk), a.pendingCount(), server.log().length]).toEqual(["abc", pending, logged]);
    expect(undo.plan("back", 3).rest).toEqual(plan.rest);
    undo.apply("back", 3);
    expect(textOf(a, chunk)).toBe("");
    expect(textOf(undo.plan("forward", 2).views, chunk)).toBe("ab");
  });

  it("works a plan out again as it is applied", async () => {
    const { document, chunk, a, b, blocks, undo } = await setup();
    edit(a, chunk, "a", undo);
    const added = Annotate.newTextBlock(document, null);
    undo.submitFlow(added.steps);
    await settle();
    expect(undo.plan("back", 2).operations).toHaveLength(2);
    b.submitFlow([Annotate.removeBlock(document, added.block)]);
    await settle();
    expect(undo.apply("back", 2).operations).toHaveLength(1);
    expect([textOf(a, chunk), blocks().some(({ id }) => id === added.block)]).toEqual(["", false]);
  });

  it("goes no further than the operation it reaches to when one before that is passed over", async () => {
    const { document, chunk, a, b, undo } = await setup();
    edit(a, chunk, "a", undo);
    edit(a, chunk, "ab", undo);
    const added = Annotate.newTextBlock(document, null);
    undo.submitFlow(added.steps);
    await settle();
    const through = undo.plan("back", 2).operations.at(-1)!.undoable.flow;
    b.submitFlow([Annotate.removeBlock(document, added.block)]);
    await settle();
    undo.apply("back", { through });
    expect(textOf(a, chunk)).toBe("a");
    expect(undo.plan("back", { through }).operations).toEqual([]);
  });

  it("takes a move between bodies back and does it again, each of which the server accepts", async () => {
    const { server, document, chunk, block, a, undo } = await setup();
    edit(a, chunk, "abcd");
    const at: BlockAt = { document, block, section: undefined };
    const wrap = Moving.steps(a, at, { document, section: undefined, after: null }, true);
    const section = wrap.find(({ target, kind }) => target.kind === "document" && kind === "create")!.target.id as DocumentId;
    a.retain({ kind: "document", id: section });
    undo.submitFlow(wrap);
    await settle();
    const embed = (a.view({ kind: "document", id: document }) as DocumentState).blocks[0]!;
    const inSection: BlockAt = { document: section, block, section: { document, block: embed.id, section: undefined } };
    // Leaves the section without a block, so that it goes.
    undo.submitFlow(Moving.steps(a, inSection, { document, section: undefined, after: null }));
    await settle();
    const places = () => ({
      outer: (a.view({ kind: "document", id: document }) as DocumentState).blocks.filter(({ id }) => id === block || id === embed.id).map(({ id }) => id),
      inner: (a.view({ kind: "document", id: section }) as DocumentState).blocks.map(({ id }) => id),
      of: (a.view({ kind: "textChunk", id: chunk }) as TextChunkState).document,
      deleted: server.log().filter(({ stream }) => stream === `referent:${(embed as { referent: string }).referent}`)
        .filter(({ kind }) => kind === "deleted" || kind === "restored").at(-1)?.kind === "deleted",
    });
    const first = { outer: [block], inner: [], of: document, deleted: true };
    const wrapped = { outer: [embed.id], inner: [block], of: section, deleted: false };
    expect(places()).toEqual({ ...first });
    for (const _ of [1, 2]) {
      back(undo);
      await settle();
      expect(places()).toEqual(wrapped);
      back(undo);
      await settle();
      expect(places()).toEqual(first);
      forward(undo);
      await settle();
      expect(places()).toEqual(wrapped);
      forward(undo);
      await settle();
      expect(places()).toEqual(first);
    }
    expect(a.rejections()).toEqual([]);
    expect(textOf(a, chunk)).toBe("abcd");
  });

  it("takes back what was restored from the history", async () => {
    const { document, chunk, block, a, blocks, undo, workspace } = await setup();
    edit(a, chunk, "abcd");
    const [link] = Annotate.toNewTopic(spanOf(a, chunk, 0, 1), workspace).slice(-1);
    a.submitFlow([link!]);
    const own = blocks().find(({ id }) => id === block) as Block;
    const held = (a.view({ kind: "textChunk", id: chunk }) as TextChunkState).placement;
    const spans = held.map(({ span }) => span);
    const state = a.view(link!.target) as LinkState;
    const section = Annotate.newSection(document, block);
    a.submitFlow(section.steps);
    await settle();
    const embed = blocks().find(({ id }) => id === section.embed) as Block;
    const shown = () => [textOf(a, chunk), blocks().some(({ id }) => id === block), blocks().some(({ id }) => id === section.embed), isDeleted(a, link!.target)];
    const cases: [Step[], () => readonly Step[]][] = [
      [[{ target: { kind: "textChunk", id: chunk }, kind: "removeRange", payload: { spans } }], () => Restoring.text(a, { document, chunk, spans })],
      [[Annotate.removeBlock(document, block)], () => Restoring.block(a, { document, block: own, held, previous: [] })],
      [[Annotate.removeBlock(document, section.embed)], () => Restoring.block(a, { document, block: embed, held: undefined, previous: [block] })],
      [[Annotate.unannotate(state.id)], () => Restoring.annotation(a, { document, chunk, link: state })],
    ];
    const before = shown();
    for (const [removal, restoring] of cases) {
      a.submitFlow(removal);
      await settle();
      const gone = shown();
      undo.submitFlow(restoring());
      await settle();
      expect(shown()).toEqual(before);
      expect(back(undo)).toBe(1);
      await settle();
      expect(shown()).toEqual(gone);
      forward(undo);
      await settle();
    }
    expect(a.rejections()).toEqual([]);
  });

  it("goes on after the page is loaded again with what was sent, once its streams are read", async () => {
    const { connect, memo, chunk, document, a, workspace } = await setup();
    const storage = memoryStorage();
    const stored = createUndoStorage(() => storage, "A");
    const undo = createUndoStacks(a, stored).of(memo);
    edit(a, chunk, "a secret", undo);
    const topic = Annotate.toNewTopic(spanOf(a, chunk, 2, 7), workspace);
    undo.submitFlow(topic);
    const section = Annotate.newSection(document, null);
    undo.submitFlow(section.steps);
    await settle();
    undo.submitFlow(Nesting.remove(a, { document, block: section.embed, section: undefined }));
    await settle();
    back(undo);
    await settle();
    a.setOnline(false);
    edit(a, chunk, "a secret!", undo);
    a.disconnect();
    expect([...storage.kept.values()].join()).not.toMatch(/secret/);

    const again = connect("A");
    const loaded = createUndoStacks(again, stored).of(memo);
    const readNext = async () => {
      // What is needed of the details of a topic is known only once their document is read.
      for (const direction of ["back", "forward", "back"] as const) {
        for (const target of loaded.plan(direction, 1).needs) again.retain(target);
        await settle();
      }
    };
    expect([back(loaded), forward(loaded)]).toEqual([0, 0]);
    await readNext();
    expect(forward(loaded)).toBe(1);
    await settle();
    for (const rest of [1, 1, 1, 1, 0]) {
      await readNext();
      expect(back(loaded)).toBe(rest);
      await settle();
    }
    expect([textOf(again, chunk), isDeleted(again, topic[0]!.target)]).toEqual(["", true]);
    for (const rest of [1, 1, 1, 1, 0]) {
      await readNext();
      expect(forward(loaded)).toBe(rest);
      await settle();
    }
    expect([textOf(again, chunk), isDeleted(again, topic[0]!.target), again.rejections()]).toEqual(["a secret", false, []]);

    clearUndoStorage(() => storage, "B");
    expect(createUndoStorage(() => storage, "B").load(memo)).toBeUndefined();
    expect(stored.load(memo)?.back).toHaveLength(4);
    clearUndoStorage(() => storage, "A");
    expect(storage.kept.size).toBe(0);
  });

  it("keeps no typed text, nor what would come after an operation that has one", async () => {
    const { memo, workspace, chunk, a } = await setup();
    const storage = memoryStorage();
    const stored = createUndoStorage(() => storage, "A");
    const undo = createUndoStacks(a, stored).of(memo);
    const { referent, steps } = Annotate.referentWithDetails("topic", "T", { kind: "workspace", id: workspace });
    a.submitFlow(steps);
    edit(a, chunk, "abcd", undo);
    undo.submitFlow(Annotate.toExisting(spanOf(a, chunk, 0, 1), referent, { add: "secret" }));
    edit(a, chunk, "abcde", undo);
    await settle();
    expect(stored.load(memo)?.back).toHaveLength(3);
    for (const count of [1, 0, 1]) {
      back(undo);
      await settle();
      expect(stored.load(memo)?.forward).toHaveLength(count);
    }
    expect([...storage.kept.values()].join()).not.toMatch(/secret/);
  });
});
