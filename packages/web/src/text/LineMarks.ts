import { StyleRef } from "@/core/domain/model/Vocabulary";
import { charKey, type LineStyle } from "@/core/domain/editing/TextChunk";

import type { VisibleChar } from "./VisibleText";

/**
 * The mark of a styled line, shown at its start: after the character at `after`, the line break that ends the line
 * before, or `-1` for the first line. `key` names it by its line break and its style.
 */
export type LineMark = { after: number; key: string; style: StyleRef };

/**
 * The marks of the lines of `chars` that `lineStyles` gives a kind: one per visible line break styled there, at the
 * start of the line it ends. A styled character that is not a line break styles no line.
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
