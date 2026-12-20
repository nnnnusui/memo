import { describe, expect, it } from "vitest";

import type { PieceId } from "@/core/domain/id";

import { LineMarks } from "./LineMarks";
import type { VisibleChar } from "./VisibleText";

const chars = (text: string): VisibleChar[] =>
  Array.from(text, (char, offset) => ({ text: char, ref: { piece: "p" as PieceId, offset } }));

describe("LineMarks", () => {
  it("marks the start of each line whose line break is styled, and nothing for another character", () => {
    const marks = LineMarks.of(chars("a\nb\nc"), { "p:1": { style: "list" }, "p:3": { style: "quote" }, "p:4": { style: "list" } } as never);
    expect(marks).toEqual([
      { after: -1, key: "line:p:1:list", style: "list" },
      { after: 1, key: "line:p:3:quote", style: "quote" },
    ]);
    expect(LineMarks.of(chars("a\nb"), {})).toEqual([]);
  });
});
