import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";

import { WorkspaceAccess } from "@/core/authz/Access";
import { Details, DocumentId, WorkspaceId } from "@/core/domain/id";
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
    await runDurableObjectAlarm(stubOf("AGGREGATE", workspace.id));
    expect(receive).toHaveBeenCalled();
    expect(await read(alice, workspace)).toBeUndefined();

    await evictDurableObject(stubOf("AGGREGATE", workspace.id));
    receive.mockRestore();
    await eventually(async () => expect(await read(alice, workspace)).toMatchObject({ state: { name: "Reading" }, facts: { revision: 2 } }));
  });

  it("refuses a gap, which its Aggregate DO fills", async () => {
    const workspace = await newWorkspace();
    await eventually(async () => expect(await read(alice, workspace)).toBeDefined());
    const projection = projectionOf(bindings, workspace.id);
    const [created] = await aggregateOf(bindings, workspace.id).eventsAfter(`workspace:${workspace.id}`, 0);
    expect(await projection.receive([{ ...created!, revision: 3 }]))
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
