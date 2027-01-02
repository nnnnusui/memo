import type { Placement } from "@/core/domain/editing/Placement";
import type { LinkState } from "@/core/domain/model/Link";
import type { VisibleChar } from "@/web/text/VisibleText";

import { Referents, type AnnotationChange, type TextMark } from "./Referents";

const sameEnds = (a: LinkState, b: LinkState): boolean =>
  JSON.stringify([a.source, a.target]) === JSON.stringify([b.source, b.target]);

/**
 * The marks of `after` and of what is gone since `before`, over what is left of the text of each in `chars`, those of
 * `placement`, the text of after. Without `before`, no change is told. What changed from `since` to `before` is told as interim.
 */
const marksOf = (p: {
  before: readonly LinkState[] | undefined;
  after: readonly LinkState[];
  placement: Placement;
  chars: readonly VisibleChar[];
  since?: readonly LinkState[] | undefined;
}): TextMark[] => {
  const present = new Map(p.before?.map((link) => [link.id, link]));
  const earlier = new Map(p.since?.map((link) => [link.id, link]));
  const isInterim = ({ id }: LinkState): boolean => {
    const [was, is] = [earlier.get(id), present.get(id)];
    return p.since !== undefined && (was && is ? !sameEnds(was, is) : was !== is);
  };
  const old = new Map([...earlier, ...present]);
  const now = new Set(p.after.map(({ id }) => id));
  const changeOf = (link: LinkState): AnnotationChange | undefined => {
    if (!now.has(link.id)) return "removed";
    const known = old.get(link.id);
    if (!p.before || (known && sameEnds(known, link))) return undefined;
    return known ? "changed" : "added";
  };
  const gone = [...old.values()].filter(({ id }) => !now.has(id));
  return Referents.marks([...p.after, ...gone], p.placement, p.chars)
    .map((mark) => ({ ...mark, change: changeOf(mark.link), ...(isInterim(mark.link) ? { interim: true } : {}) }));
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
