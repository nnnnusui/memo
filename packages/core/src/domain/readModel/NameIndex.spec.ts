import { describe, expect, it } from "vitest";

import type { Block } from "../model/Document";
import { StyleRef } from "../model/Vocabulary";
import { Details, ReferentId, type TextChunkId } from "../id";
import { event, resetRevisions, uuidOf } from "./eventFixture";
import { createNameIndex, derivedName, nameLength } from "./NameIndex";

const text = (id: string, chunk: string, style?: StyleRef) => ({ id, kind: "text", chunk, ...(style ? { style } : {}) }) as Block;
const texts: Record<string, string> = { h: "食品\n生鮮", b: "  牛乳と卵\nパン", e: "", l: "あ".repeat(nameLength + 5) };
const textOf = (chunk: TextChunkId) => texts[chunk] ?? "";

describe("derivedName", () => {
  it("takes the first line of the heading, else of the first other text block, trimmed and cut", () => {
    expect(derivedName([text("1", "h", StyleRef.system("heading")), text("2", "b")], textOf)).toBe("食品");
    expect(derivedName([text("1", "b", StyleRef.system("quote")), text("2", "h")], textOf)).toBe("牛乳と卵");
    expect(derivedName([{ id: "0", kind: "embed", referent: "s" } as Block, text("1", "b")], textOf)).toBe("牛乳と卵");
    expect(derivedName([text("1", "e", StyleRef.system("heading")), text("2", "b")], textOf)).toBe("牛乳と卵");
    expect(derivedName([text("1", "e")], textOf)).toBeUndefined();
    expect(derivedName([], textOf)).toBeUndefined();
    expect(derivedName([text("1", "l")], textOf)).toBe(`${"あ".repeat(nameLength)}…`);
  });
});

describe("NameIndex", () => {
  it("tells the referents an event may rename, and derives their names from what is stored", () => {
    resetRevisions();
    const index = createNameIndex();
    const piece = { id: "p", text: "見出し\n本文" };
    const s = ReferentId.from(uuidOf("s"));
    const body = Details.of(s);
    const changed = [
      event(`referent:${s}`, "created", { id: s, kind: "section", parent: { kind: "document", id: "d" } }),
      event(`document:${body}`, "created", { id: body }),
      event("textChunk:c", "created", { id: "c", document: body }),
      event("textChunk:c", "textWritten", { piece, after: null }),
      event(`document:${body}`, "blockAdded", { block: { id: "b", kind: "text", chunk: "c" }, after: null }),
      event(`referent:${s}`, "nameDerived", { name: "見出し" }),
    ].map((it) => index.apply(it));
    expect(changed).toEqual([[s], [s], [s], [s], [s], []]);
    expect(index.derive(s)).toBe("見出し");
    expect(index.stored(s)).toBe("見出し");
    expect(index.live(s)).toBe(true);
    index.apply(event(`referent:${s}`, "deleted", {}));
    expect(index.live(s)).toBe(false);
  });
});
