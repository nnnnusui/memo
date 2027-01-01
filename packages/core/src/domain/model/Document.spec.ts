import { describe, expect, it } from "vitest";

import { Command } from "@/shared/core/es/runtime/Command";
import type { AnyAggregate } from "@/shared/core/es/runtime/Aggregate";
import type { AnyEvent } from "@/shared/core/es/runtime/Event";

import { doStep } from "../revertFixture";
import { Blocks, Document, type DocumentState } from "./Document";
import { StyleRef } from "./Vocabulary";

const document = Document as unknown as AnyAggregate;

const run = (state: DocumentState | undefined, kind: string, payload: unknown) => {
  const result = document.handle(state, Command.create(kind, payload));
  if (!result.ok) return { error: result.error };
  const events = result.events.map((event) => ({ ...event, metadata: {} }) as unknown as AnyEvent);
  return { state: events.reduce((current, event) => document.apply(current, event) as DocumentState, state), events };
};

const steps = (...list: [kind: string, payload: unknown][]): DocumentState =>
  list.reduce<DocumentState>((state, [kind, payload]) => {
    const result = run(state, kind, payload);
    if (!result.state) throw new Error(JSON.stringify(result.error));
    return result.state;
  }, run(undefined, "create", { id: "d", parent: { kind: "referent", id: "m" } }).state!);

const heading = { id: "h", kind: "text", chunk: "c1" };
const body = { id: "t", kind: "text", chunk: "c2" };
const embed = { id: "e", kind: "embed", referent: "s" };

describe("Document", () => {
  it("orders text blocks and embeds, and lists its text chunks in that order", () => {
    const state = steps(["addBlock", { block: body, after: null }], ["addBlock", { block: heading, after: null }],
      ["addBlock", { block: embed, after: "t" }]);
    expect(state.blocks.map((it) => it.id)).toEqual(["h", "t", "e"]);
    expect(Blocks.chunksOf(state.blocks)).toEqual(["c1", "c2"]);
    expect(steps(["addBlock", { block: body, after: null }], ["addBlock", { block: embed, after: null }],
      ["moveBlock", { block: "e", after: "t" }]).blocks.map((it) => it.id)).toEqual(["t", "e"]);
  });

  it("refuses a block it has, a text chunk in another block, an unknown place, and a block after itself", () => {
    const state = steps(["addBlock", { block: body, after: null }]);
    expect(run(state, "addBlock", { block: body, after: null })).toEqual({ error: { kind: "blockAlreadyAdded", block: "t" } });
    expect(run(state, "addBlock", { block: { ...heading, chunk: "c2" }, after: null }))
      .toEqual({ error: { kind: "chunkAlreadyPlaced", chunk: "c2" } });
    expect(run(state, "addBlock", { block: heading, after: "x" })).toEqual({ error: { kind: "blockNotFound", block: "x" } });
    expect(run(state, "moveBlock", { block: "t", after: "t" })).toEqual({ error: { kind: "blockNotFound", block: "t" } });
  });

  it("styles a text block and takes its style off, but not an embed", () => {
    const state = steps(["addBlock", { block: heading, after: null }], ["addBlock", { block: embed, after: "h" }]);
    const styled = run(state, "styleBlock", { block: "h", style: StyleRef.system("heading") }).state!;
    expect(styled.blocks[0]).toEqual({ ...heading, style: StyleRef.system("heading") });
    expect(run(styled, "styleBlock", { block: "h", style: null }).state!.blocks[0]).toEqual(heading);
    expect(run(state, "styleBlock", { block: "e", style: "見出し" })).toEqual({ error: { kind: "notText", block: "e" } });
  });

  it("restores a block after the nearest one before it that is there, and not one it has", () => {
    const state = steps(["addBlock", { block: body, after: null }], ["addBlock", { block: embed, after: "t" }]);
    const placeOf = (previous: string[]) => run(state, "restoreBlock", { block: heading, previous }).state!.blocks.map((it) => it.id);
    expect(placeOf(["x", "t", "y"])).toEqual(["t", "h", "e"]);
    expect(placeOf(["x"])).toEqual(["h", "t", "e"]);
    expect(run(state, "restoreBlock", { block: body, previous: [] })).toEqual({ error: { kind: "blockAlreadyAdded", block: "t" } });
    expect(run(state, "restoreBlock", { block: { ...heading, chunk: "c2" }, previous: [] }))
      .toEqual({ error: { kind: "chunkAlreadyPlaced", chunk: "c2" } });
  });

  it("takes every change back, and the taking back too", () => {
    const state = steps(["addBlock", { block: body, after: null }], ["addBlock", { block: embed, after: "t" }],
      ["addBlock", { block: { id: "l", kind: "text", chunk: "c3", style: StyleRef.system("heading") }, after: "e" }]);
    for (const step of [
      { kind: "addBlock", payload: { block: heading, after: "t" } },
      { kind: "restoreBlock", payload: { block: heading, previous: ["t"] } },
      { kind: "removeBlock", payload: { block: "e" } },
      { kind: "styleBlock", payload: { block: "t", style: StyleRef.system("heading") } },
      { kind: "styleBlock", payload: { block: "l", style: null } },
      { kind: "moveBlock", payload: { block: "l", after: null } },
      { kind: "moveBlock", payload: { block: "t", after: "l" } },
      { kind: "moveBlockIn", payload: { block: heading, previous: ["t"], from: "other" } },
      { kind: "moveBlockOut", payload: { block: "e", to: "other" } },
    ]) {
      const done = doStep(document, state, [step]);
      const undone = doStep(document, done.state, done.undo);
      expect(done.state).not.toEqual(state);
      expect(undone.state).toEqual(state);
      expect(doStep(document, undone.state, undone.undo).state).toEqual(done.state);
    }
  });

  it("tells where a block that moved in came from, and where one that moved out went", () => {
    const state = steps(["addBlock", { block: body, after: null }], ["addBlock", { block: embed, after: "t" }]);
    expect(run(state, "moveBlockIn", { block: heading, previous: ["x", "t"], from: "other" }).events).toEqual([
      expect.objectContaining({ kind: "blockMovedIn", payload: { block: heading, after: "t", from: "other" } }),
    ]);
    expect(run(state, "moveBlockOut", { block: "e", to: "other" }).events).toEqual([
      expect.objectContaining({ kind: "blockMovedOut", payload: { block: "e", content: { kind: "embed", referent: "s" }, to: "other" } }),
    ]);
    expect(run(state, "moveBlockIn", { block: body, previous: [], from: "other" })).toEqual({ error: { kind: "blockAlreadyAdded", block: "t" } });
    expect(run(state, "moveBlockOut", { block: "x", to: "other" })).toEqual({ error: { kind: "blockNotFound", block: "x" } });
  });

  it("refuses to take back a style that was changed since", () => {
    const state = steps(["addBlock", { block: body, after: null }]);
    expect(run(state, "styleBlock", { block: "t", style: null, from: StyleRef.system("heading") })).toEqual({ error: { kind: "changedSince" } });
  });

  it("records what a removed block held", () => {
    const state = steps(["addBlock", { block: embed, after: null }]);
    const removed = run(state, "removeBlock", { block: "e" });
    expect(removed.state!.blocks).toEqual([]);
    expect(removed.events).toEqual([expect.objectContaining({
      kind: "blockRemoved", payload: { block: "e", content: { kind: "embed", referent: "s" } },
    })]);
  });
});
