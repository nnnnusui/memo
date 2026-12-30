import type { LinkState } from "@/core/domain/model/Link";
import type { VisibleChar } from "@/web/text/VisibleText";

import { Referents, type AnnotationChange, type TextMark } from "./Referents";

const sameEnds = (a: LinkState, b: LinkState): boolean =>
  JSON.stringify([a.source, a.target]) === JSON.stringify([b.source, b.target]);

/**
 * The marks of `after` and of what is gone since `before`, over whichever of `chars`, the text of after, both ends of
 * each show in. Without `before`, no change is told.
 */
const marksOf = (p: {
  before: readonly LinkState[] | undefined;
  after: readonly LinkState[];
  chars: readonly VisibleChar[];
}): TextMark[] => {
  const old = new Map(p.before?.map((link) => [link.id, link]));
  const now = new Set(p.after.map(({ id }) => id));
  const changeOf = (link: LinkState): AnnotationChange | undefined => {
    if (!now.has(link.id)) return "removed";
    const known = old.get(link.id);
    if (!p.before || (known && sameEnds(known, link))) return undefined;
    return known ? "changed" : "added";
  };
  const gone = p.before?.filter(({ id }) => !now.has(id)) ?? [];
  return Referents.marks([...p.after, ...gone], p.chars)
    .filter(({ start, end }) => start >= 0 && end >= start)
    .map((mark) => ({ ...mark, change: changeOf(mark.link) }));
};

export const AnnotationDiff = { marksOf };
