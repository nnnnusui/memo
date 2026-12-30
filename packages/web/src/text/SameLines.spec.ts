import { describe, expect, it } from "vitest";

import { charKey } from "@/core/domain/editing/TextChunk";
import { PieceId } from "@/core/domain/id";

import { SameLines } from "./SameLines";
import type { VisibleChar } from "./VisibleText";

const piece = PieceId.generate();
const all = Array.from("ab\ncd\n\nxyz", (text, offset): VisibleChar => ({ text, ref: { piece, offset } }));
/** By the offsets in `all`. */
const chars = (...offsets: number[]) => offsets.map((offset) => all[offset]!);
const pairs = (from: VisibleChar[], to: VisibleChar[]) =>
  [...SameLines.of(from, to)].map(([one, other]) => [one, other].map((name) => all.findIndex(({ ref }) => charKey(ref) === name)));

describe("SameLines", () => {
  it("pairs each line with itself, an empty one by its line break", () => {
    expect(pairs(all, all)).toEqual([[0, 0], [3, 3], [6, 6], [7, 7]]);
  });

  it("finds a line whose start was changed, and leaves out one that is gone", () => {
    expect(pairs(chars(0, 1, 2, 3, 4, 5, 6), chars(3, 7, 4, 5))).toEqual([[3, 3]]);
    expect(pairs(chars(0, 1, 2), chars(7, 1, 2))).toEqual([[0, 7]]);
  });

  it("has the lines that were joined by the same name", () => {
    expect(pairs(chars(0, 1, 2, 3, 4), chars(0, 1, 3, 4))).toEqual([[0, 0], [3, 0]]);
  });
});
