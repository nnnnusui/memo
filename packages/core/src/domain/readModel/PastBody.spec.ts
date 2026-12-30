import { beforeEach, describe, expect, it } from "vitest";

import { targetOf } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import { Placement } from "../editing/Placement";
import { DocumentId, type PieceId } from "../id";
import { Piece } from "../model/Piece";
import { StyleRef } from "../model/Vocabulary";
import { event, nameOf, resetRevisions, uuidOf } from "./eventFixture";
import { PastBody } from "./PastBody";

const document = `document:${uuidOf("d")}`;
const chunkOf = (name: string) => `textChunk:${uuidOf(name)}`;
const placeOf = (piece: string, start: number, end: number) => ({ piece: uuidOf(piece), start, end });

/** The pieces of the texts are named by their texts. */
const setup = () => {
  const events: StoredEvent[] = [];
  const hidden = new Set<string>();
  const links = new Map<string, string[]>();
  const add = (at: number, stream: string, kind: string, payload: unknown) => {
    events.push(event(stream, kind, payload, undefined, at));
  };
  const textOf = (piece: PieceId) => nameOf(piece);
  const read = (at: number) => PastBody.read({
    document: DocumentId.from(uuidOf("d")), at,
    read: async (target, time) => {
      const own = events.filter(({ stream }) => targetOf(stream).id === target.id);
      return hidden.has(nameOf(target.id)) ? undefined : PastBody.stateOf({ target, events: own, at: time, textOf });
    },
    linksEverOf: async (chunk) => links.get(nameOf(chunk)) ?? [],
  });
  /** Such as `a: ES`, a heading as `# a: ES`, or `a?` for a text chunk that is missing. */
  const body = async (at: number) => {
    const past = await read(at);
    return past?.blocks.map((block) => {
      if (block.kind === "embed") return `embed ${nameOf(block.referent)}`;
      const state = past.chunks[block.chunk];
      if (!state) return `${nameOf(block.chunk)}?`;
      const text = Placement.visibleSpans(state.placement).map((span) => Piece.slice(past.pieces[span.piece]!, span)).join("");
      return `${block.style ? "# " : ""}${nameOf(block.chunk)}: ${text}`;
    });
  };
  return {
    add, body, hidden,
    linksAt: async (at: number) => (await read(at))?.links.map(({ id }) => nameOf(id)),
    annotate: (at: number, chunk: string, link: string) => {
      const place = { piece: uuidOf("ES"), offset: 0 };
      const source = { kind: "text", chunk: uuidOf(chunk), start: place, end: place };
      links.set(chunk, [...links.get(chunk) ?? [], uuidOf(link)]);
      add(at, `link:${uuidOf(link)}`, "created", { id: uuidOf(link), kind: "refersTo", source, target: { kind: "referent", id: uuidOf("r") } });
    },
    addText: (at: number, chunk: string, after: string | null = null) => {
      add(at, chunkOf(chunk), "created", { id: uuidOf(chunk), document: uuidOf("d") });
      const block = { id: uuidOf(`block ${chunk}`), kind: "text", chunk: uuidOf(chunk) };
      add(at, document, "blockAdded", { block, after: after && uuidOf(`block ${after}`) });
    },
    write: (at: number, chunk: string, text: string) =>
      add(at, chunkOf(chunk), "textWritten", { piece: { id: uuidOf(text), text }, after: null }),
  };
};

describe("a past body", () => {
  beforeEach(resetRevisions);

  it("has the blocks, the text and the styles of its time", async () => {
    const t = setup();
    t.add(1, document, "created", { id: uuidOf("d") });
    t.addText(2, "a");
    t.write(3, "a", "ES");
    t.addText(4, "b", "a");
    t.add(5, document, "blockStyled", { block: uuidOf("block a"), style: StyleRef.system("heading") });
    t.add(6, chunkOf("a"), "rangeRemoved", { from: { piece: uuidOf("ES"), offset: 0 }, to: { piece: uuidOf("ES"), offset: 0 } });
    t.add(7, document, "blockAdded", { block: { id: uuidOf("block s"), kind: "embed", referent: uuidOf("s") }, after: null });
    t.add(8, document, "blockRemoved", { block: uuidOf("block a") });
    const bodies = await Promise.all([0, 1, 2, 3, 4, 5, 6, 7, 8].map(t.body));
    expect(bodies).toEqual([
      [], [], ["a: "], ["a: ES"], ["a: ES", "b: "], ["# a: ES", "b: "], ["# a: S", "b: "], ["embed s", "# a: S", "b: "], ["embed s", "b: "],
    ]);
  });

  it("ends each stream at its last event of the time, though an earlier one is told to be later", async () => {
    const t = setup();
    t.add(1, document, "created", { id: uuidOf("d") });
    t.addText(1, "a");
    t.write(5, "a", "S");
    t.write(4, "a", "E");
    t.write(6, "a", "+");
    expect(await t.body(4)).toEqual(["a: ES"]);
    expect(await t.body(5)).toEqual(["a: ES"]);
  });

  it("has text that was moved between two text chunks in the one that held it then", async () => {
    const t = setup();
    t.add(1, document, "created", { id: uuidOf("d") });
    t.addText(1, "a");
    t.addText(1, "b", "a");
    t.write(2, "a", "ES");
    const move = { moveId: uuidOf("m"), spans: [placeOf("ES", 1, 2)] };
    t.add(3, chunkOf("b"), "rangePlaced", { ...move, after: null });
    t.add(3, chunkOf("a"), "rangeMovedOut", { ...move, target: uuidOf("b") });
    expect(await t.body(2)).toEqual(["a: ES", "b: "]);
    expect(await t.body(3)).toEqual(["a: E", "b: S"]);
  });

  it("has the links of its time on its texts, but those that the reader may not read", async () => {
    const t = setup();
    t.add(1, document, "created", { id: uuidOf("d") });
    t.addText(1, "a");
    t.write(1, "a", "ES");
    t.annotate(2, "a", "l");
    t.annotate(3, "a", "m");
    t.add(4, `link:${uuidOf("l")}`, "deleted", {});
    expect(await Promise.all([1, 2, 3, 4].map(t.linksAt))).toEqual([[], ["l"], ["l", "m"], ["m"]]);
    t.hidden.add("m");
    expect(await t.linksAt(3)).toEqual(["l"]);
  });

  it("misses a text chunk that the reader may not read, and is not there when they may not read the document", async () => {
    const t = setup();
    t.add(1, document, "created", { id: uuidOf("d") });
    t.addText(1, "a");
    t.hidden.add("a");
    expect(await t.body(1)).toEqual(["a?"]);
    t.hidden.add("d");
    expect(await t.body(1)).toBeUndefined();
  });
});
