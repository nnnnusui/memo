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

/**
 * `marks` with how each differs from what `linkOf` has of it elsewhere: `missing` when that is `null`, and nothing while
 * it is not known.
 */
const against = (
  marks: readonly TextMark[],
  linkOf: (link: LinkState) => LinkState | null | undefined,
  missing: AnnotationChange,
): TextMark[] => marks.map((mark) => {
  const other = linkOf(mark.link);
  if (other === null) return { ...mark, change: missing };
  return other && !sameEnds(other, mark.link) ? { ...mark, change: "changed" } : mark;
});

export const AnnotationDiff = { marksOf, against };
