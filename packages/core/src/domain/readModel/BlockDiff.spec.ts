import { describe, expect, it } from "vitest";

import { BlockId, TextChunkId } from "../id";
import type { Block } from "../model/Document";
import { StyleRef } from "../model/Vocabulary";
import { BlockDiff } from "./BlockDiff";
import { nameOf, uuidOf } from "./eventFixture";

/** A heading is named with a `#`. */
const blocksOf = (names: string): Block[] => names.split(" ").filter((name) => name !== "").map((name) => {
  const id = name.replace("#", "");
  const block = { id: BlockId.from(uuidOf(id)), kind: "text" as const, chunk: TextChunkId.from(uuidOf(`text ${id}`)) };
  return name.startsWith("#") ? { ...block, style: StyleRef.system("heading") } : block;
});

const signs = { kept: "", added: "+", removed: "-" };

const briefly = (before: string, after: string): string => {
  const { blocks, reordered } = BlockDiff.of(blocksOf(before), blocksOf(after));
  const each = blocks.map(({ block, change, styled }) => `${signs[change]}${nameOf(block.id)}${styled ? "*" : ""}`);
  return [...each, ...(reordered ? ["reordered"] : [])].join(" ");
};

describe("what differs between the blocks of two bodies", () => {
  it.each([
    ["a b", "a b", "a b"],
    ["", "a b", "+a +b"],
    ["a b", "", "-a -b"],
    ["a x y b", "a n b", "a -x -y +n b"],
    ["x a", "a", "-x a"],
    ["a b", "#a b", "a* b"],
    ["#a b", "a b", "a* b"],
    ["a b c", "c a b", "c a b reordered"],
    ["a x b", "b n a", "b +n a -x reordered"],
  ])("from %j to %j is %j", (before, after, expected) => {
    expect(briefly(before, after)).toBe(expected);
  });
});
