import { describe, expect, it } from "vitest";

import { Facts } from "@/shared/core/es/Facts";
import { Command, type Target } from "@/shared/core/es/runtime/Command";

import { Checks } from "./Checks";

/** Text chunk `s` of document `d` shows `p` and keeps `r` as removed text; `x` is a chunk of document `e`. */
const chunks: Record<string, unknown> = {
  s: {
    id: "s",
    document: "d",
    placement: [
      { span: { piece: "p", start: 0, end: 2 }, state: { kind: "visible" } },
      { span: { piece: "r", start: 0, end: 1 }, state: { kind: "removed" } },
    ],
  },
  x: { id: "x", document: "e", placement: [{ span: { piece: "q", start: 0, end: 4 }, state: { kind: "visible" } }] },
};
const load = async (target: Target) =>
  ({ state: target.kind === "textChunk" ? chunks[target.id] : undefined, facts: Facts.empty });

const addBlock = (block: Record<string, string>) =>
  Checks.document({
    target: { kind: "document", id: "d" },
    command: Command.create("addBlock", { block: { id: "b", ...block }, after: null }),
    facts: Facts.empty,
    load,
  });

const text = (chunk: string, piece: string) =>
  ({ kind: "text", chunk, start: { piece, offset: 0 }, end: { piece, offset: 1 } });
const setSource = (kind: "create" | "resource", source: unknown) =>
  Checks.link({
    target: { kind: "link", id: "l" },
    command: kind === "create"
      ? Command.create(kind, { id: "l", kind: "refersTo", source, target: { kind: "referent", id: "t" } })
      : Command.create(kind, { source }),
    facts: Facts.empty,
    load,
  });

describe("Checks.document", () => {
  it("lets a text block name a text chunk of its document only", async () => {
    expect(await addBlock({ kind: "text", chunk: "s" })).toEqual({ ok: true });
    expect(await addBlock({ kind: "text", chunk: "x" })).toEqual({ ok: false, error: { kind: "notInDocument", chunk: "x" } });
    expect(await addBlock({ kind: "text", chunk: "missing" })).toMatchObject({ error: { kind: "notInDocument" } });
  });

  it("leaves other blocks and commands alone", async () => {
    expect(await addBlock({ kind: "embed", referent: "t" })).toEqual({ ok: true });
    const removal = Command.create("removeBlock", { block: "b" });
    expect(await Checks.document({ target: { kind: "document", id: "d" }, command: removal, facts: Facts.empty, load })).toEqual({ ok: true });
  });
});

describe("Checks.link", () => {
  it("lets a text source be set only on characters visible in the chunk it names", async () => {
    expect(await setSource("create", text("s", "p"))).toEqual({ ok: true });
    expect(await setSource("resource", text("s", "r"))).toEqual({ ok: false, error: { kind: "spanNotVisible", chunk: "s" } });
    expect(await setSource("create", text("s", "q"))).toMatchObject({ error: { kind: "spanNotVisible" } });
    expect(await setSource("create", text("missing", "p"))).toMatchObject({ error: { kind: "spanNotVisible" } });
  });

  it("leaves a referent source alone", async () => {
    expect(await setSource("create", { kind: "referent", id: "c" })).toEqual({ ok: true });
  });
});
