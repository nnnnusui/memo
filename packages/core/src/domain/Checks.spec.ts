import { describe, expect, it } from "vitest";

import { Actor } from "@/shared/core/es/Actor";
import { Facts, type StreamFacts } from "@/shared/core/es/Facts";
import { Command, type Target } from "@/shared/core/es/runtime/Command";

import { Checks } from "./Checks";
import { Details, ReferentId } from "./id";

const createdBy = (actor: Actor): StreamFacts => ({ revision: 1, created: { actor, at: 0 }, updated: { actor, at: 0 } });

/**
 * The text chunk `s` of the document `d` shows `p` and keeps `r` as removed text; `x` is a chunk of the document `e`.
 */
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

const addBlock = (block: Record<string, string>, kind = "addBlock") =>
  Checks.document({
    target: { kind: "document", id: "d" },
    command: Command.create(kind, { block: { id: "b", ...block }, after: null }),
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
    expect(await addBlock({ kind: "text", chunk: "x" }, "restoreBlock")).toEqual({ ok: false, error: { kind: "notInDocument", chunk: "x" } });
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

describe("the rule of commands passed on to the domain", () => {
  const bob = Actor.user("bob");
  const carol = Actor.user("carol");
  const comment = ReferentId.generate();
  const details = Details.of(comment);
  const memo = ReferentId.generate();
  const memoText = Details.of(memo);
  const loaded: Record<string, { state: unknown; facts: StreamFacts }> = {
    [`referent:${comment}`]: { state: { kind: "comment", parent: { kind: "document", id: memoText } }, facts: createdBy(bob) },
    [`referent:${memo}`]: { state: { kind: "memo", parent: { kind: "workspace", id: "w" } }, facts: createdBy(carol) },
    [`document:${details}`]: { state: { blocks: [] }, facts: createdBy(bob) },
    "textChunk:cs": { state: { document: details, placement: [] }, facts: createdBy(bob) },
    "textChunk:ms": { state: { document: memoText, placement: [] }, facts: createdBy(carol) },
    "link:l": {
      state: { source: { kind: "text", chunk: "ms", start: {}, end: {} }, target: { kind: "referent", id: comment } },
      facts: createdBy(bob),
    },
  };
  const loadAll = async (target: Target) => loaded[`${target.kind}:${target.id}`] ?? { state: undefined, facts: Facts.empty };
  const passed = (kind: string, payload: unknown, actor: Actor) => {
    const command = Command.create(kind, payload);
    return { ...command, metadata: { ...command.metadata, actor, authority: "domainDefault" as const } };
  };
  const ask = async (check: typeof Checks.textChunk, target: Target, kind: string, payload: unknown, actor: Actor) =>
    check({ target, command: passed(kind, payload, actor), facts: (await loadAll(target)).facts, load: loadAll });
  const write = { piece: { id: "n", text: "!" }, after: null };

  it("lets the creator of a comment write in its details, and refuses anyone else", async () => {
    expect(await ask(Checks.textChunk, { kind: "textChunk", id: "cs" }, "writeText", write, bob)).toEqual({ ok: true });
    expect(await ask(Checks.textChunk, { kind: "textChunk", id: "cs" }, "writeText", write, carol))
      .toEqual({ ok: false, error: { kind: "notCreator" } });
    expect(await ask(Checks.textChunk, { kind: "textChunk", id: "ms" }, "writeText", write, carol))
      .toEqual({ ok: false, error: { kind: "notCreator" } });
  });

  it("finds the comment a new aggregate is created in from what its payload names", async () => {
    expect(await ask(Checks.textChunk, { kind: "textChunk", id: "new" }, "create", { id: "new", document: details }, bob)).toEqual({ ok: true });
    expect(await ask(Checks.document, { kind: "document", id: Details.of(ReferentId.generate()) }, "create", {}, bob))
      .toEqual({ ok: false, error: { kind: "notCreator" } });
    expect(await ask(Checks.referent, { kind: "referent", id: comment }, "rename", { label: "x" }, bob)).toEqual({ ok: true });
  });

  it("lets the creator of a link to their own comment change it, and its sources be in their own comment", async () => {
    expect(await ask(Checks.link, { kind: "link", id: "l" }, "delete", {}, bob)).toEqual({ ok: true });
    expect(await ask(Checks.link, { kind: "link", id: "l" }, "delete", {}, carol)).toEqual({ ok: false, error: { kind: "notCreator" } });
    expect(await ask(Checks.link, { kind: "link", id: "l" }, "retarget", { target: { kind: "referent", id: memo } }, bob))
      .toEqual({ ok: false, error: { kind: "notCreator" } });
    const fromComment = { id: "n", kind: "refersTo", source: { kind: "referent", id: comment }, target: { kind: "referent", id: memo } };
    expect(await ask(Checks.link, { kind: "link", id: "n" }, "create", fromComment, bob)).toEqual({ ok: true });
  });

  it("leaves a command allowed by a role alone", async () => {
    const command = { ...Command.create("writeText", write), metadata: { ...Command.create("writeText", write).metadata, actor: carol } };
    expect(await Checks.textChunk({ target: { kind: "textChunk", id: "cs" }, command, facts: Facts.empty, load: loadAll })).toEqual({ ok: true });
  });
});
