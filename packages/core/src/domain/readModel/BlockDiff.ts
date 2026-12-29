import type { Block } from "../model/Document";
import { StyleRef } from "../model/Vocabulary";

/** `styled` is for a kept block whose style changed. */
export type BlockChange = { block: Block; change: "kept" | "added" | "removed"; styled: boolean };

const styleKey = (block: Block): string | undefined => (block.kind === "text" && block.style ? StyleRef.key(block.style) : undefined);

/**
 * In the order of `after`, each removed block after the one it followed. `reordered`: whether the kept blocks changed
 * their order.
 */
const of = (before: readonly Block[], after: readonly Block[]): { blocks: readonly BlockChange[]; reordered: boolean } => {
  const old = new Map(before.map((block) => [block.id, block]));
  const kept = after.filter(({ id }) => old.has(id)).map(({ id }) => id);
  const blocks = after.map((block): BlockChange => {
    const was = old.get(block.id);
    return { block, change: was ? "kept" : "added", styled: was !== undefined && styleKey(was) !== styleKey(block) };
  });
  before.forEach((block, index) => {
    if (kept.includes(block.id)) return;
    const previous = blocks.findIndex((each) => each.block.id === before[index - 1]?.id);
    blocks.splice(previous + 1, 0, { block, change: "removed", styled: false });
  });
  const reordered = before.filter(({ id }) => kept.includes(id)).some(({ id }, index) => id !== kept[index]);
  return { blocks, reordered };
};

export const BlockDiff = { of };
