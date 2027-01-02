import { describe, expect, it } from "vitest";

import { PieceId, TextChunkId } from "../id";
import { Piece, type CharRef } from "../model/Piece";
import { Placement } from "./Placement";

const texts = new Map<PieceId, string>();
const piece = (text: string): Piece => {
  const created = { id: PieceId.generate(), text };
  texts.set(created.id, text);
  return created;
};
const at = (p: Piece, offset: number): CharRef => ({ piece: p.id, offset });
const render = (placement: Placement): string =>
  Placement.visibleSpans(placement).map((span) => Piece.slice(texts.get(span.piece) ?? "", span)).join("");
const unwrap = (result: ReturnType<typeof Placement.insertAfter>): Placement => {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.placement;
};

describe("Placement", () => {
  const hello = piece("Hello world");
  const base = unwrap(Placement.insertAfter(Placement.empty, null, [Piece.span(hello)]));

  it("inserts after a character, splitting its range", () => {
    const comma = piece(",");
    const next = unwrap(Placement.insertAfter(base, at(hello, 4), [Piece.span(comma)]));
    expect(render(next)).toBe("Hello, world");
    expect(next).toHaveLength(3);
  });

  it("counts offsets in code points", () => {
    const emoji = piece("a😀b");
    const placed = unwrap(Placement.insertAfter(Placement.empty, null, [Piece.span(emoji)]));
    const next = unwrap(Placement.insertAfter(placed, at(emoji, 1), [Piece.span(piece("!"))]));
    expect(render(next)).toBe("a😀!b");
  });

  it("puts a later insert after the same character before an earlier one", () => {
    const first = unwrap(Placement.insertAfter(base, at(hello, 4), [Piece.span(piece("A"))]));
    const second = unwrap(Placement.insertAfter(first, at(hello, 4), [Piece.span(piece("B"))]));
    expect(render(second)).toBe("HelloBA world");
  });

  it("keeps removed characters as tombstones that inserts can still refer to", () => {
    const removed = Placement.remove(base, [{ piece: hello.id, start: 5, end: 11 }]);
    expect(render(removed)).toBe("Hello");
    const next = unwrap(Placement.insertAfter(removed, at(hello, 7), [Piece.span(piece("!"))]));
    expect(render(next)).toBe("Hello!");
  });

  it("restores only what is removed of the ranges, in its place", () => {
    const target = TextChunkId.generate();
    const removed = Placement.remove(base, [{ piece: hello.id, start: 2, end: 7 }]);
    const written = unwrap(Placement.insertAfter(removed, at(hello, 4), [Piece.span(piece("!"))]));
    const movedOut = Placement.setState(written, [{ piece: hello.id, start: 9, end: 11 }], { kind: "movedOut", to: target });
    const restored = Placement.restore(movedOut, [{ piece: hello.id, start: 3, end: 11 }]);
    expect(render(restored)).toBe("Helo! wor");
    expect(Placement.removedSpansIn(movedOut, [{ piece: hello.id, start: 3, end: 11 }]).map(({ start, end }) => [start, end])).toEqual([[3, 5], [5, 7]]);
    expect(Placement.removedSpansIn(restored, [{ piece: hello.id, start: 3, end: 11 }])).toEqual([]);
  });

  it("merges neighboring ranges of the same piece in the same state", () => {
    const removed = Placement.remove(base, [{ piece: hello.id, start: 2, end: 4 }]);
    const again = Placement.remove(removed, [{ piece: hello.id, start: 4, end: 5 }]);
    expect(again.map((entry) => entry.state.kind)).toEqual(["visible", "removed", "visible"]);
  });

  it("moves a range, keeping its characters", () => {
    const moved = unwrap(Placement.move(base, at(hello, 0), at(hello, 4), at(hello, 10)));
    expect(render(moved)).toBe(" worldHello");
    const next = unwrap(Placement.insertAfter(moved, at(hello, 4), [Piece.span(piece("!"))]));
    expect(render(next)).toBe(" worldHello!");
  });

  it("refuses a move into the moved range and a reversed range", () => {
    expect(Placement.move(base, at(hello, 0), at(hello, 4), at(hello, 2))).toMatchObject({
      ok: false,
      error: { kind: "targetInsideRange" },
    });
    expect(Placement.move(base, at(hello, 4), at(hello, 0), null)).toMatchObject({
      ok: false,
      error: { kind: "invalidRange" },
    });
  });

  it("refuses to place a character twice", () => {
    expect(Placement.insertAfter(base, null, [{ piece: hello.id, start: 3, end: 4 }])).toMatchObject({
      ok: false,
      error: { kind: "alreadyPlaced" },
    });
  });

  it("finds the visible ends of a range whose own ends are removed, and none where nothing is left", () => {
    const ends = (placement: Placement, from: number, to: number) => {
      const found = Placement.visibleEndsIn(placement, at(hello, from), at(hello, to));
      return found && [found.start.offset, found.end.offset];
    };
    const without = (...offsets: number[]) =>
      Placement.remove(base, offsets.map((start) => ({ piece: hello.id, start, end: start + 1 })));
    expect(ends(base, 0, 4)).toEqual([0, 4]);
    expect(ends(without(0), 0, 4)).toEqual([1, 4]);
    expect(ends(without(4), 0, 4)).toEqual([0, 3]);
    expect(ends(without(0, 2, 4), 0, 4)).toEqual([1, 3]);
    expect(ends(without(1, 2), 1, 2)).toBeUndefined();
    expect(ends(base, 4, 0)).toBeUndefined();
    expect(ends(base, 0, 99)).toBeUndefined();
    const moved = Placement.setState(base, [{ piece: hello.id, start: 4, end: 5 }], { kind: "movedOut", to: TextChunkId.generate() });
    expect(ends(moved, 0, 4)).toBeUndefined();
    expect(ends(moved, 0, 5)).toEqual([0, 5]);
  });

  it("finds the last of some characters among those removed at a place", () => {
    const removed = Placement.remove(base, [{ piece: hello.id, start: 2, end: 5 }]);
    const last = (after: CharRef | null, ...offsets: number[]) =>
      Placement.lastRemovedAfter(removed, after, offsets.map((offset) => at(hello, offset)))?.offset;
    expect(last(at(hello, 1), 4, 2, 8)).toBe(4);
    expect(last(at(hello, 1), 8)).toBeUndefined();
    expect(last(at(hello, 0), 4)).toBeUndefined();
    expect(Placement.lastRemovedAfter(Placement.remove(base, [Piece.span(hello)]), null, [at(hello, 0)])).toEqual(at(hello, 0));
  });

  it("forwards a reference to a moved-out character", () => {
    const target = TextChunkId.generate();
    const movedOut = Placement.setState(base, [{ piece: hello.id, start: 6, end: 11 }], { kind: "movedOut", to: target });
    expect(render(movedOut)).toBe("Hello ");
    expect(Placement.check(movedOut, at(hello, 7))).toEqual({ kind: "charMovedOut", char: at(hello, 7), to: target });
  });

  it("follows the trail of a moved character to the chunk that holds it, and stops at a chunk it does not know", () => {
    const [a, b, c] = [TextChunkId.generate(), TextChunkId.generate(), TextChunkId.generate()];
    const world = [{ piece: hello.id, start: 6, end: 11 }];
    const placements = new Map<TextChunkId, Placement>([
      [a, Placement.setState(base, world, { kind: "movedOut", to: b })],
      [b, unwrap(Placement.insertAfter(Placement.empty, null, world))],
    ]);
    const placementOf = (id: TextChunkId) => placements.get(id);
    expect(Placement.trail(a, at(hello, 0), placementOf)).toEqual({ chunks: [a], holder: a });
    expect(Placement.trail(a, at(hello, 7), placementOf)).toEqual({ chunks: [a, b], holder: b });

    placements.set(b, Placement.setState(placements.get(b) ?? [], world, { kind: "movedOut", to: c }));
    expect(Placement.trail(a, at(hello, 7), placementOf)).toEqual({ chunks: [a, b, c] });
    expect(Placement.trail(a, at(piece("?"), 0), placementOf)).toEqual({ chunks: [a] });
  });
});
