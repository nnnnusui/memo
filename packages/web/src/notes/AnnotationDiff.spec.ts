import { describe, expect, it } from "vitest";

import { LinkId, PieceId, ReferentId, TextChunkId } from "@/core/domain/id";
import type { LinkState } from "@/core/domain/model/Link";
import { LinkKind } from "@/core/domain/model/Vocabulary";

import { AnnotationDiff } from "./AnnotationDiff";

const piece = PieceId.generate();
const at = (offset: number) => ({ piece, offset });
const chars = [..."ES"].map((text, offset) => ({ text, ref: at(offset) }));
const link = (start = 0, end = 1): LinkState => ({
  id: LinkId.generate(), kind: LinkKind.refersTo, deleted: false,
  source: { kind: "text", chunk: TextChunkId.generate(), start: at(start), end: at(end) },
  target: { kind: "referent", id: ReferentId.generate() },
});
const changesOf = (before: readonly LinkState[] | undefined, after: readonly LinkState[]) =>
  AnnotationDiff.marksOf({ before, after, chars }).map((mark) => [mark.link.id, mark.change]);

describe("the marks of the annotations of two times", () => {
  it("tells those added, changed and removed", () => {
    const [kept, added, changed, removed] = [link(), link(), link(), link()];
    const retargeted = { ...changed, target: link().target };
    expect(changesOf([kept, changed, removed], [kept, added, retargeted])).toEqual([
      [kept.id, undefined], [added.id, "added"], [changed.id, "changed"], [removed.id, "removed"],
    ]);
  });

  it("tells of marks how they differ from what is known of them elsewhere", () => {
    const [kept, unknown, changed, missing] = [link(), link(), link(), link()];
    const others = new Map<string, LinkState | null>([[kept.id, kept], [changed.id, { ...changed, target: link().target }], [missing.id, null]]);
    const marks = AnnotationDiff.marksOf({ before: undefined, after: [kept, unknown, changed, missing], chars });
    expect(AnnotationDiff.against(marks, ({ id }) => others.get(id), "removed").map(({ change }) => change))
      .toEqual([undefined, undefined, "changed", "removed"]);
  });

  it("tells of no change without an earlier time", () => {
    const only = link();
    expect(changesOf(undefined, [only])).toEqual([[only.id, undefined]]);
  });

  it("leaves out one whose text does not show, wholly or in part", () => {
    expect(changesOf([link(0, 2), link(5, 6)], [link(1, 0)])).toEqual([]);
  });
});
