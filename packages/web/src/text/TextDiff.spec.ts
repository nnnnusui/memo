import { describe, expect, it } from "vitest";

import { Placement, type PlacementResult } from "@/core/domain/editing/Placement";
import { PieceId, TextChunkId } from "@/core/domain/id";
import { Piece } from "@/core/domain/model/Piece";

import { TextDiff } from "./TextDiff";
import { VisibleText } from "./VisibleText";

const [abc, x] = [{ id: PieceId.generate(), text: "abc" }, { id: PieceId.generate(), text: "x" }];
const pieceText = (id: PieceId) => [abc, x].find((piece) => piece.id === id)?.text;
const at = (piece: Piece, offset: number) => ({ piece: piece.id, offset });
const done = (result: PlacementResult): Placement => {
  if (!result.ok) throw new Error(result.error.kind);
  return result.placement;
};
const start = done(Placement.insertAfter(Placement.empty, null, [Piece.span(abc)]));

/** Such as `a[-b][+x]c`. */
const briefly = (before: Placement | undefined, after: Placement | undefined): string => {
  const { chars, statusOnly, moved } = TextDiff.of({ before, after, pieceText });
  const removedAt = (index: number) => statusOnly.filter((it) => it.after === index).map(({ text }) => `[-${text}]`).join("");
  const shown = after ? VisibleText.of(after, pieceText) : [];
  expect(chars).toHaveLength(shown.length);
  const text = shown.map((char, index) => `${chars[index] ? `[+${char.text}]` : char.text}${removedAt(index)}`).join("");
  return `${removedAt(-1)}${text}${moved ? " moved" : ""}`;
};

describe("what differs between two states of a text", () => {
  it("tells the characters written and removed, the removed ones in their places", () => {
    const removed = Placement.remove(start, [{ piece: abc.id, start: 1, end: 2 }]);
    const after = done(Placement.insertAfter(removed, at(abc, 0), [Piece.span(x)]));
    expect(briefly(start, after)).toBe("a[+x][-b]c");
    expect(briefly(start, Placement.remove(start, [{ piece: abc.id, start: 0, end: 2 }]))).toBe("[-ab]c");
    expect(TextDiff.isEmpty(TextDiff.of({ before: start, after, pieceText }))).toBe(false);
  });

  it("tells where the text removed is from, also when it is of several pieces", () => {
    const written = done(Placement.insertAfter(start, at(abc, 0), [Piece.span(x)]));
    const after = Placement.remove(written, [{ piece: abc.id, start: 0, end: 2 }, Piece.span(x)]);
    const [removed] = TextDiff.of({ before: written, after, pieceText }).statusOnly;
    expect(removed).toMatchObject({ text: "axb", spans: [
      { piece: abc.id, start: 0, end: 1 }, { piece: x.id, start: 0, end: 1 }, { piece: abc.id, start: 1, end: 2 },
    ] });
  });

  it("leaves out what was written and removed in between, and what was removed before", () => {
    const written = done(Placement.insertAfter(start, at(abc, 2), [Piece.span(x)]));
    const removed = Placement.remove(written, [{ piece: x.id, start: 0, end: 1 }]);
    expect(briefly(start, removed)).toBe("abc");
    expect(briefly(removed, removed)).toBe("abc");
    expect(TextDiff.isEmpty(TextDiff.of({ before: start, after: removed, pieceText }))).toBe(true);
  });

  it("has everything of a text that came into the body added, and of one that left it removed", () => {
    expect(briefly(undefined, start)).toBe("[+a][+b][+c]");
    expect(briefly(start, undefined)).toBe("[-abc]");
  });

  it("tells on the text before what is gone since, with all that was removed together", () => {
    const written = done(Placement.insertAfter(start, at(abc, 0), [Piece.span(x)]));
    const after = Placement.remove(written, [Piece.span(x), { piece: abc.id, start: 1, end: 2 }]);
    const { chars, statusOnly } = TextDiff.onBefore({ before: written, after, pieceText });
    expect(chars.map((char) => (char?.kind === "gone" ? char.removed.text : undefined))).toEqual([undefined, "xb", "xb", undefined]);
    expect(statusOnly).toEqual([]);
    expect(TextDiff.onBefore({ before: start, after: written, pieceText }).chars).toEqual([undefined, undefined, undefined]);
    expect(TextDiff.onBefore({ before: start, after: undefined, pieceText }).chars).toHaveLength(3);
  });

  it("tells that characters changed their order", () => {
    expect(briefly(start, done(Placement.move(start, at(abc, 0), at(abc, 0), at(abc, 2))))).toBe("bca moved");
  });

  it("has text moved to another text chunk removed from the one and added to the other", () => {
    const target = TextChunkId.generate();
    const spans = [{ piece: abc.id, start: 1, end: 3 }];
    expect(briefly(start, Placement.setState(start, spans, { kind: "movedOut", to: target }))).toBe("a[-bc]");
    expect(briefly(Placement.empty, done(Placement.insertAfter(Placement.empty, null, spans)))).toBe("[+b][+c]");
  });
});
