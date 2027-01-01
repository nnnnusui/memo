import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";

import { WorkspaceAccess } from "@/core/authz/Access";
import { Details, DocumentId, ReferentId, WorkspaceId } from "@/core/domain/id";
import { Command } from "@/shared/core/es/runtime/Command";
import { uuidv7 } from "@/shared/fn/uuidv7";

import { AggregateDO } from "./AggregateDO";
import { aggregateOf, projectionOf } from "./Env";
import { ProjectionDO } from "./ProjectionDO";
import { alice, bindings, bob, eventually, newWorkspace, read, send, stubOf } from "./testing";

afterEach(() => {
  vi.restoreAllMocks();
});

const accessOf = (workspace: { id: string }) => ({ kind: "access", id: WorkspaceAccess.of(WorkspaceId.from(workspace.id)) });

describe("Aggregate DO", () => {
  it("keeps what it accepted over an eviction, and takes a command sent twice once", async () => {
    const workspace = await newWorkspace();
    const rename = () => send(alice, workspace, "rename", { name: "Reading" }, { idempotencyKey: "k" });
    const first = await rename();
    await evictDurableObject(stubOf("AGGREGATE", workspace.id));
    expect(await rename()).toEqual(first);
    expect(await aggregateOf(bindings, workspace.id).load(workspace)).toMatchObject({ state: { name: "Reading" }, facts: { revision: 2 } });
  });

  it("lets the owner of a new workspace go on at once, through what each command leads to", async () => {
    const workspace = await newWorkspace();
    const memo = { kind: "referent", id: uuidv7() };
    const document = { kind: "document", id: Details.of(memo.id as Parameters<typeof Details.of>[0]) };
    const chunk = { kind: "textChunk", id: uuidv7() };
    for (const [target, kind, payload] of [
      [accessOf(workspace), "grant", { user: "bob", role: "commenter" }],
      [memo, "create", { id: memo.id, kind: "memo", label: "Notes", parent: workspace }],
      [document, "create", { id: document.id }],
      [chunk, "create", { id: chunk.id, document: DocumentId.from(document.id) }],
      [chunk, "writeText", { piece: { id: uuidv7(), text: "ES" }, after: null }],
    ] as const) expect(await send(alice, target, kind, payload)).toMatchObject({ ok: true });

    expect(await send(bob, chunk, "writeText", { piece: { id: uuidv7(), text: "!" }, after: null }))
      .toMatchObject({ ok: false, error: { kind: "forbidden", reason: { kind: "needsRole", role: "editor" } } });
    await eventually(async () => expect((await read(bob, chunk))?.facts.revision).toBe(2));
  });

  it("sends what an event leads to again, when the first attempt failed", async () => {
    const effect = vi.spyOn(AggregateDO.prototype, "dispatchEffect").mockRejectedValue(new Error("down"));
    const workspace = await newWorkspace();
    expect(effect).toHaveBeenCalled();
    expect(await send(alice, workspace, "rename", { name: "Reading" })).toMatchObject({ ok: false, error: { kind: "forbidden" } });

    effect.mockRestore();
    await eventually(async () => expect(await send(alice, workspace, "rename", { name: "Reading" })).toMatchObject({ ok: true }));
  });

  it("accepts every one of the commands sent at once", async () => {
    const workspace = await newWorkspace();
    const results = await Promise.all(Array.from({ length: 20 }, (_, n) => send(alice, workspace, "rename", { name: `W${n}` })));
    expect(results.filter((result) => result.ok)).toHaveLength(20);
    expect((await aggregateOf(bindings, workspace.id).load(workspace)).facts.revision).toBe(21);
  });
});

describe("what follows from events", () => {
  const state = async <T>(target: { kind: string; id: string }) => (await aggregateOf(bindings, target.id).load(target)).state as T;
  const at = (piece: string, offset: number) => ({ piece, offset });

  /** A memo of alice's workspace with one text chunk, and the means to write in it and to add another. */
  const newMemo = async () => {
    const workspace = await newWorkspace();
    const memo = { kind: "referent", id: uuidv7() };
    const document = { kind: "document", id: Details.of(ReferentId.from(memo.id)) as string };
    const accepted = async (...args: Parameters<typeof send>) => {
      const result = await send(...args);
      if (!result.ok) throw new Error(JSON.stringify(result.error));
      return result;
    };
    const addChunk = async (in_ = document, after: string | null = null) => {
      const chunk = { kind: "textChunk", id: uuidv7() };
      await accepted(alice, chunk, "create", { id: chunk.id, document: in_.id });
      await accepted(alice, in_, "addBlock", { block: { id: uuidv7(), kind: "text", chunk: chunk.id }, after });
      return chunk;
    };
    const write = async (chunk: { kind: string; id: string }, text: string, after: { piece: string; offset: number } | null = null) => {
      const piece = { id: uuidv7(), text };
      await accepted(alice, chunk, "writeText", { piece, after });
      return piece.id;
    };
    await accepted(alice, memo, "create", { id: memo.id, kind: "memo", label: "Notes", parent: workspace });
    await accepted(alice, document, "create", { id: document.id });
    return { workspace, memo, document, chunk: await addChunk(), accepted, addChunk, write };
  };

  it("reassigns the parts of a document with it, the later ones included, but not one given another access", async () => {
    const { workspace, document, chunk, accepted, addChunk } = await newMemo();
    const apart = await addChunk();
    const accesses = [uuidv7(), uuidv7()] as const;
    for (const id of accesses) {
      await accepted(alice, { kind: "access", id }, "create", { workspace: workspace.id, owner: "alice" });
    }
    await accepted(alice, { kind: "assignment", id: apart.id }, "assign", { access: accesses[0] });
    await accepted(alice, { kind: "assignment", id: document.id }, "assign", { access: accesses[1] });
    const accessNamedBy = async (id: string) => (await state<{ access: string }>({ kind: "assignment", id })).access;
    expect(await accessNamedBy(chunk.id)).toBe(accesses[1]);
    expect(await accessNamedBy(apart.id)).toBe(accesses[0]);
    expect(await accessNamedBy((await addChunk()).id)).toBe(accesses[1]);
  });

  it("gives no event for a text removed already, and has the events tell what a command takes back", async () => {
    const { chunk, write } = await newMemo();
    const piece = await write(chunk, "消す");
    const spans = [{ piece, start: 0, end: 2 }];
    const dispatch = (kind: string, options: Parameters<typeof Command.create>[2]) =>
      aggregateOf(bindings, chunk.id).dispatch(chunk, Command.create(kind, { spans }, options), alice);
    expect(await dispatch("removeRange", { correlationId: "flow" })).toMatchObject({ ok: true, events: [{ kind: "rangeRemoved", payload: { spans } }] });
    expect(await dispatch("removeRange", {})).toEqual({ ok: true, events: [] });
    expect(await dispatch("restoreRange", { correlationId: "undo", reverts: "flow" }))
      .toMatchObject({ ok: true, events: [{ metadata: { correlationId: "undo", reverts: "flow" } }] });
  });

  it("moves text between text chunks to the end, with its text", async () => {
    const { memo, chunk, accepted, addChunk, write } = await newMemo();
    const target = await addChunk();
    const piece = await write(chunk, "移す文");
    await accepted(alice, chunk, "beginMoveOut", { moveId: uuidv7(), from: at(piece, 0), to: at(piece, 2), target: target.id, after: null });
    expect(await state(chunk)).toMatchObject({ placement: [{ state: { kind: "movedOut", to: target.id } }] });
    expect(await state(target)).toMatchObject({ placement: [{ span: { piece, start: 0, end: 3 }, state: { kind: "visible" } }] });
    // The target is the first block, so its text, written elsewhere, gives the name.
    await eventually(async () => expect(await state(memo)).toMatchObject({ derivedName: "移す文" }));
  });

  it("derives a name from the first line, and sends it only when it changes", async () => {
    const { memo, chunk, write } = await newMemo();
    const piece = await write(chunk, "食品\n生鮮");
    await eventually(async () => expect(await state(memo)).toMatchObject({ derivedName: "食品" }));
    const { revision } = (await aggregateOf(bindings, memo.id).load(memo)).facts;
    await write(chunk, "と魚", at(piece, 4));
    expect((await aggregateOf(bindings, memo.id).load(memo)).facts.revision).toBe(revision);
    await write(chunk, "生鮮");
    await eventually(async () => expect(await state(memo)).toMatchObject({ derivedName: "生鮮食品" }));
  });

  it("deletes a section with its embed, and restores it with that", async () => {
    const { document, accepted } = await newMemo();
    const section = { kind: "referent", id: uuidv7() };
    const block = uuidv7();
    await accepted(alice, section, "create", { id: section.id, kind: "section", parent: { kind: "document", id: document.id } });
    await accepted(alice, document, "addBlock", { block: { id: block, kind: "embed", referent: section.id }, after: null });
    await accepted(alice, document, "removeBlock", { block });
    expect(await state(section)).toMatchObject({ deleted: true });
    await accepted(alice, document, "restoreBlock", { block: { id: block, kind: "embed", referent: section.id }, previous: [] });
    expect(await state(section)).toMatchObject({ deleted: false });
  });

  it("has what a block holds belong to the document that the block moves to, and names both by what they have then", async () => {
    const { memo, document, accepted, write } = await newMemo();
    const section = { kind: "referent", id: uuidv7() };
    const body = { kind: "document", id: Details.of(ReferentId.from(section.id)) as string };
    const [chunk, block, embed] = [{ kind: "textChunk", id: uuidv7() }, uuidv7(), uuidv7()];
    await accepted(alice, section, "create", { id: section.id, kind: "section", parent: { kind: "document", id: document.id } });
    await accepted(alice, body, "create", { id: body.id });
    await accepted(alice, document, "addBlock", { block: { id: embed, kind: "embed", referent: section.id }, after: null });
    await accepted(alice, chunk, "create", { id: chunk.id, document: document.id });
    const moving = { id: block, kind: "text", chunk: chunk.id };
    await accepted(alice, document, "addBlock", { block: moving, after: null });
    await write(chunk, "食品");
    await eventually(async () => expect(await state(memo)).toMatchObject({ derivedName: "食品" }));

    await accepted(alice, body, "moveBlockIn", { block: moving, previous: [], from: document.id });
    await accepted(alice, document, "moveBlockOut", { block, to: body.id });
    expect(await state(chunk)).toMatchObject({ document: body.id });
    await eventually(async () => expect(await state(section)).toMatchObject({ derivedName: "食品" }));
    await eventually(async () => expect(await state(memo)).not.toHaveProperty("derivedName"));
    expect(await send(alice, body, "moveBlockIn", { block: { ...moving, id: uuidv7() }, previous: [], from: document.id })).toMatchObject({ ok: false });
  });
});

describe("Projection DO", () => {
  it("shows a workspace to its owner and to nobody without a role", async () => {
    const workspace = await newWorkspace();
    await eventually(async () => expect(await read(alice, workspace)).toMatchObject({ state: { name: "Learning" } }));
    for (const target of [workspace, accessOf(workspace), { kind: "assignment", id: workspace.id }]) {
      expect(await read(bob, target)).toBeUndefined();
    }
    expect(await read(alice, { kind: "workspace", id: uuidv7() })).toBeUndefined();
  });

  it("gets every event once it recovers", async () => {
    const receive = vi.spyOn(ProjectionDO.prototype, "receive").mockRejectedValue(new Error("down"));
    const workspace = await newWorkspace();
    await send(alice, workspace, "rename", { name: "Reading" });
    await eventually(async () => expect(receive).toHaveBeenCalled());
    expect(await read(alice, workspace)).toBeUndefined();

    await evictDurableObject(stubOf("AGGREGATE", workspace.id));
    receive.mockRestore();
    await eventually(async () => expect(await read(alice, workspace)).toMatchObject({ state: { name: "Reading" }, facts: { revision: 2 } }));
  });

  it("refuses a gap, which its Aggregate DO fills", async () => {
    const workspace = await newWorkspace();
    await eventually(async () => expect(await read(alice, workspace)).toBeDefined());
    const projection = projectionOf(bindings, workspace.id);
    const { events: [created] } = await aggregateOf(bindings, workspace.id).eventsAfter(`workspace:${workspace.id}`, 0);
    expect(await projection.receive({ events: [{ ...created!, revision: 3 }], pieces: {} }))
      .toEqual({ ok: false, error: { kind: "gap", stream: `workspace:${workspace.id}`, expected: 2 } });

    await runInDurableObject(stubOf("PROJECTION", workspace.id), (_, { storage }) => {
      storage.sql.exec("DELETE FROM states");
    });
    await send(alice, workspace, "rename", { name: "Reading" });
    await eventually(async () => expect(await read(alice, workspace)).toMatchObject({ state: { name: "Reading" }, facts: { revision: 2 } }));
  });

  it("builds a state of another version again, before it answers or receives", async () => {
    const workspace = await newWorkspace();
    await eventually(async () => expect(await read(alice, workspace)).toBeDefined());
    const before = await read(alice, workspace);
    const outdate = () => runInDurableObject(stubOf("PROJECTION", workspace.id), (_, { storage }) => {
      storage.sql.exec("UPDATE states SET version = 0, json = '{}'");
    });
    await outdate();
    expect(await read(alice, workspace)).toEqual(before);

    await outdate();
    await send(alice, workspace, "rename", { name: "Reading" });
    await eventually(async () => expect(await read(alice, workspace)).toMatchObject({ state: { name: "Reading" }, facts: { revision: 2 } }));
  });
});
