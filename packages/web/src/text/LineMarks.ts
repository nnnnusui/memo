import { StyleRef } from "@/core/domain/model/Vocabulary";
import { charKey, type LineStyle } from "@/core/domain/editing/TextChunk";

import type { VisibleChar } from "./VisibleText";

/**
 * `after` is the line break that ends the line before, or `-1` for the first line. `key` names the mark by its own line
 * break and its style.
 */
export type LineMark = { after: number; key: string; style: StyleRef };

/**
 * A styled character that is not a line break styles no line.
 * @example
 *   // "a\nb\n" with both breaks styled as a list: marks after -1 and after 1
 *   LineMarks.of(chars, lineStyles);
 */
const of = (chars: readonly VisibleChar[], lineStyles: Readonly<Record<string, LineStyle>>): LineMark[] => {
  const marks: LineMark[] = [];
  let start = -1;
  chars.forEach((char, index) => {
    if (char.text !== "\n") return;
    const key = charKey(char.ref);
    const style = lineStyles[key]?.style;
    if (style !== undefined) marks.push({ after: start, key: `line:${key}:${StyleRef.key(style)}`, style });
    start = index;
  });
  return marks;
};

export const LineMarks = { of };
