import { charKey } from "@/core/domain/editing/TextChunk";

import type { VisibleChar } from "./VisibleText";

/** A line is up to and with its line break, and is named by its first character. */
const linesOf = (chars: readonly VisibleChar[]): { name: string; keys: string[] }[] => {
  const lines: { name: string; keys: string[] }[] = [];
  let ended = true;
  for (const { ref, text } of chars) {
    const key = charKey(ref);
    if (ended) lines.push({ name: key, keys: [] });
    lines.at(-1)?.keys.push(key);
    ended = text === "\n";
  }
  return lines;
};

/**
 * By the name of each line of `from`, that of the line of `to` with the first of its characters that is still there. A
 * line that has none is left out, and lines that were joined are by the same name.
 * @example
 *   // "a\nb" became "a\nxb"
 *   SameLines.of(from, to); // the line of a: the line of a; the line of b: that of x
 */
const of = (from: readonly VisibleChar[], to: readonly VisibleChar[]): ReadonlyMap<string, string> => {
  const holder = new Map(linesOf(to).flatMap(({ name, keys }) => keys.map((key) => [key, name] as const)));
  return new Map(linesOf(from).flatMap(({ name, keys }) => {
    const kept = keys.find((key) => holder.has(key));
    return kept === undefined ? [] : [[name, holder.get(kept)!] as const];
  }));
};

export const SameLines = { of };
