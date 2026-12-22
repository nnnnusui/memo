import { describe, expect, it } from "vitest";

import { Command } from "@/shared/core/es/runtime/Command";
import type { AnyAggregate } from "@/shared/core/es/runtime/Aggregate";
import type { AnyEvent } from "@/shared/core/es/runtime/Event";

import { Blocks, Document, type DocumentState } from "./Document";

const document = Document as unknown as AnyAggregate;

/** Handles `kind` on `state` and applies its events, or gives the error, with the events it recorded. */
const run = (state: DocumentState | undefined, kind: string, payload: unknown) => {
  const result = document.handle(state, Command.create(kind, payload));
  if (!result.ok) return { error: result.error };
  const events = result.events.map((event) => ({ ...event, metadata: {} }) as unknown as AnyEvent);
  return { state: events.reduce((current, event) => document.apply(current, event) as DocumentState, state), events };
};

/** Runs each step in turn from a new document, failing at the first error. */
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
    const styled = run(state, "styleBlock", { block: "h", style: "見出し" }).state!;
    expect(styled.blocks[0]).toEqual({ ...heading, style: "見出し" });
    expect(run(styled, "styleBlock", { block: "h", style: null }).state!.blocks[0]).toEqual(heading);
    expect(run(state, "styleBlock", { block: "e", style: "見出し" })).toEqual({ error: { kind: "notText", block: "e" } });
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
