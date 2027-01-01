import { describe, expect, it } from "vitest";

import { Placement, type PlacementResult } from "@/core/domain/editing/Placement";
import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import { BlockId, LinkId, PieceId, ReferentId, TextChunkId } from "@/core/domain/id";
import type { Block } from "@/core/domain/model/Document";
import type { LinkState } from "@/core/domain/model/Link";
import { Piece } from "@/core/domain/model/Piece";
import { LinkKind } from "@/core/domain/model/Vocabulary";
import type { PastBody } from "@/core/domain/readModel/PastBody";

import { compare, hasInterim, railOf } from "./BodyDiff";

const [ab, x, y] = ["ab", "x", "y"].map((text) => ({ id: PieceId.generate(), text })) as [Piece, Piece, Piece];
const pieces = Object.fromEntries([ab, x, y].map(({ id, text }) => [id, text]));
const done = (result: PlacementResult): Placement => {
  if (!result.ok) throw new Error(result.error.kind);
  return result.placement;
};
const textBlock = (): Extract<Block, { kind: "text" }> => ({ kind: "text", id: BlockId.generate(), chunk: TextChunkId.generate() });
const block = textBlock();
const written = (piece: Piece, on: Placement = Placement.empty, after: number | null = null) =>
  done(Placement.insertAfter(on, after === null ? null : { piece: ab.id, offset: after }, [Piece.span(piece)]));

const bodyOf = (texts: readonly (readonly [Extract<Block, { kind: "text" }>, Placement])[], links: readonly LinkState[] = []): PastBody => ({
  blocks: texts.map(([each]) => each),
  chunks: Object.fromEntries(texts.map(([{ chunk }, placement]) => [chunk, { placement, lineStyles: {} } as unknown as TextChunkState])),
  pieces,
  links: [...links],
});
const text = written(ab);
const since = bodyOf([[block, text]]);

/** Each run of the text by how it is told, such as `+x` for added and `~x` for interim. */
const told = ({ chars, diff }: ReturnType<typeof compare>["rows"][number]) => [
  ...chars.map((char, index) => `${{ added: "+", arrived: "~", gone: "" }[diff?.chars[index]?.kind ?? "gone"]}${char.text}`),
  ...diff?.statusOnly.map((removed) => `-${removed.interim ? "~" : ""}${removed.text}`) ?? [],
];

describe("interim changes", () => {
  it("are told apart from what the later body changes", () => {
    const before = written(x, text, 0);
    const after = Placement.remove(written(y, before, 1), [{ piece: ab.id, start: 1, end: 2 }]);
    const { rows: [row] } = compare(bodyOf([[block, after]]), bodyOf([[block, before]]), since);
    expect(told(row!)).toEqual(["a", "~x", "+y", "-b"]);
    expect([hasInterim(row!), railOf(row!)]).toEqual([true, undefined]);
  });

  it("are told of what they removed, and of what they wrote in what goes", () => {
    const before = Placement.remove(written(x, text, 1), [{ piece: ab.id, start: 0, end: 1 }]);
    const { rows: [row] } = compare(bodyOf([]), bodyOf([[block, before]]), since);
    expect(told(row!)).toEqual(["-~a", "-b", "-~x"]);
    expect(railOf(row!)).toBe("removed");
  });

  it("are told of blocks that came and went", () => {
    const [came, kept] = [textBlock(), textBlock()];
    const before = bodyOf([[came, written(x)], [kept, written(y)]]);
    const { rows } = compare(before, before, bodyOf([[block, text], [kept, written(y)]]));
    expect(rows.map((row) => [row.block.id, railOf(row), hasInterim(row)])).toEqual([
      [block.id, "interim", true], [came.id, "interim", true], [kept.id, undefined, false],
    ]);
    expect(rows.map(told)).toEqual([["-~ab"], ["~x"], ["y"]]);
  });

  it("are told of annotations", () => {
    const link = (): LinkState => ({
      id: LinkId.generate(), kind: LinkKind.refersTo, deleted: false,
      source: { kind: "text", chunk: block.chunk, start: { piece: ab.id, offset: 0 }, end: { piece: ab.id, offset: 1 } },
      target: { kind: "referent", id: ReferentId.generate() },
    });
    const [kept, came, went, undone] = [link(), link(), link(), link()];
    const of = (...links: LinkState[]) => bodyOf([[block, text]], links);
    const { rows: [row] } = compare(of(kept, came), of(kept, came, undone), of(kept, went, undone));
    expect(Object.fromEntries(row!.marks.map((mark) => [mark.link.id, [mark.change, mark.interim ?? false]]))).toEqual({
      [kept.id]: [undefined, false], [came.id]: [undefined, true], [went.id]: ["removed", true], [undone.id]: ["removed", false],
    });
  });

  it("are told of a style by the rail", () => {
    const styled = { ...block, style: { kind: "system", name: "heading" } } as unknown as typeof block;
    const now = bodyOf([[styled, text]]);
    const { rows: [row] } = compare(now, now, since);
    expect([railOf(row!), hasInterim(row!)]).toEqual(["interim", true]);
  });

  it("are not told without the body before them", () => {
    const { rows: [row] } = compare(bodyOf([[block, written(x, text, 0)]]), since);
    expect([told(row!), hasInterim(row!)]).toEqual([["a", "+x", "b"], false]);
  });
});
