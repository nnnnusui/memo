import { describe, expect, it } from "vitest";

import { Details, LinkId, PieceId, ReferentId, TextChunkId, WorkspaceId } from "../id";
import type { LinkEnd, LinkState } from "../model/Link";
import { LinkKind, type ReferentKind } from "../model/Vocabulary";
import type { ReferentState } from "../model/Referent";
import type { TextChunkState } from "../editing/TextChunk";
import { nameOf, uuidOf } from "./eventFixture";
import { RelationGraph, type RelationEdge, type RelationSources } from "./RelationGraph";

const id = (name: string) => ReferentId.from(uuidOf(name));
const workspace = WorkspaceId.from("w");
const end = (referent: string): LinkEnd => ({ kind: "referent", id: id(referent) });
const char = { piece: PieceId.from("p"), offset: 0 };

let next = 0;
const link = (kind: LinkKind, source: LinkEnd, target: LinkEnd, extra: Partial<LinkState> = {}): LinkState =>
  ({ id: LinkId.from(`l${next++}`), kind, source, target, deleted: false, ...extra });

/** A link between two relations: `inverseOf` or `subRelationOf`. */
const property = (kind: LinkKind, from: string, to: string) => link(kind, end(from), end(to));
/** A link from `subject` to `object` stating `label`. */
const states = (subject: string, label: string, object: string) => link(LinkKind.relation, end(subject), end(object), { relation: id(label) });
/** A mention of `object` in the text chunk `chunk`. */
const mention = (chunk: string, object: string, extra: Partial<LinkState> = {}) =>
  link(LinkKind.refersTo, { kind: "text", chunk: TextChunkId.from(chunk), start: char, end: char }, end(object), extra);

/**
 * The sources of `links`, where the text chunk `inA` is in the details of Aさん, `inPage` in the text of the memo `memo`
 * and `inComment` in the details of a comment; `movedToA` is in the details of Bさん, but its text moved out to `inA`.
 */
const sourcesOf = (links: LinkState[], deleted: string[] = []): RelationSources => {
  const referent = (key: string, kind: ReferentKind = "topic"): ReferentState =>
    ({ id: id(key), kind, label: key, parent: { kind: "workspace", id: workspace }, aliases: {}, deleted: deleted.includes(key) }) as ReferentState;
  // The text chunks, by the referent whose details hold them, which `Details` finds from a UUID.
  const owners: Record<string, string> = { inA: "a", inPage: "memo", inComment: "comment", movedToA: "b" };
  const kinds: Record<string, ReferentKind> = { memo: "memo", comment: "comment" };
  return {
    links,
    referent: (key) => {
      const name = nameOf(key);
      return referent(name, kinds[name]);
    },
    chunk: (key): TextChunkState | undefined => {
      const owner = owners[key];
      const document = owner && Details.of(id(owner));
      const state = key === "movedToA" ? { kind: "movedOut", to: TextChunkId.from("inA") } as const : { kind: "visible" } as const;
      const placement = [{ span: { piece: char.piece, start: char.offset, end: char.offset + 1 }, state }];
      return document ? { id: key, document, placement, lineStyles: {} } : undefined;
    },
  };
};

/** The edges as `subject -(relation)-> object`, derived ones marked with `~`, and `?` for an undefined relation. */
const show = (sources: RelationSources) =>
  RelationGraph.edges(sources).map(text);

/**
 * An edge as `subject -(relation)-> object`, derived ones marked with `~`, `?` for an undefined relation, `…` for a
 * mention.
 */
const text = (edge: RelationEdge) => {
  const relation = edge.kind === "mention" ? "…" : edge.relation ?? "?";
  return `${edge.kind === "derived" ? "~" : ""}${nameOf(edge.subject)}-${nameOf(relation)}->${nameOf(edge.object)}`;
};

const family = [
  property(LinkKind.subRelationOf, "father", "parent"),
  property(LinkKind.subRelationOf, "mother", "parent"),
  property(LinkKind.subRelationOf, "parent", "kin"),
  property(LinkKind.inverseOf, "parent", "child"),
];

describe("RelationGraph", () => {
  it("states a relation only by a link of kind relation, not by an annotation labeled with one", () => {
    expect(show(sourcesOf([...family, states("a", "father", "b")]))).toEqual(["a-father->b", "~b-child->a"]);
    expect(show(sourcesOf([...family, mention("inA", "b", { relation: id("father") })]))).toEqual([]);
  });

  it("draws one edge for a relation stated twice between the same referents", () => {
    const twice = { ...states("a", "father", "b"), id: LinkId.from("again") };
    expect(show(sourcesOf([...family, states("a", "father", "b"), twice]))).toEqual(["a-father->b", "~b-child->a"]);
  });

  it("derives an inverse through the nearest super-relation with one, or leaves it undefined", () => {
    expect(show(sourcesOf([...family, states("a", "mother", "m")]))).toEqual(["a-mother->m", "~m-child->a"]);
    expect(show(sourcesOf([states("a", "school", "u")]))).toEqual(["a-school->u", "~u-?->a"]);
  });

  it("reads inverseOf both ways, and a relation that is its own inverse as symmetric", () => {
    expect(show(sourcesOf([...family, states("c", "child", "a")]))).toEqual(["c-child->a", "~a-parent->c"]);
    expect(show(sourcesOf([property(LinkKind.inverseOf, "sibling", "sibling"), states("a", "sibling", "c")])))
      .toEqual(["a-sibling->c", "~c-sibling->a"]);
  });

  it("derives no inverse that a stated edge already gives", () => {
    expect(show(sourcesOf([...family, states("a", "father", "b"), states("b", "child", "a")])))
      .toEqual(["a-father->b", "b-child->a"]);
    expect(show(sourcesOf([states("a", "school", "u"), states("u", "alumnus", "a")])))
      .toEqual(["a-school->u", "u-alumnus->a"]);
  });

  it("leaves out deleted links and edges to deleted referents", () => {
    expect(show(sourcesOf([{ ...states("a", "father", "b"), deleted: true }]))).toEqual([]);
    expect(show(sourcesOf([states("a", "father", "b")], ["b"]))).toEqual([]);
  });

  it("ends on a cycle of subRelationOf", () => {
    const words = RelationGraph.vocabulary([property(LinkKind.subRelationOf, "x", "y"), property(LinkKind.subRelationOf, "y", "x")]);
    expect(RelationGraph.inverse(id("x"), words)).toBeUndefined();
    expect(RelationGraph.subRelations(id("x"), words).map(nameOf)).toEqual(["x", "y"]);
    expect(RelationGraph.superRelations(id("x"), words).map(nameOf)).toEqual(["y"]);
  });

  it("selects the edges of a relation and its sub-relations, and the inverses derived from them", () => {
    const links = [...family, states("a", "father", "b"), states("a", "friend", "f"), states("b", "mother", "g")];
    const sources = sourcesOf(links);
    const words = RelationGraph.vocabulary(links);
    const kin = RelationGraph.select(RelationGraph.edges(sources, words), { relations: [id("kin")] }, words);
    expect(kin.map(text))
      .toEqual(["a-father->b", "b-mother->g", "~b-child->a", "~g-child->b"]);
    expect(RelationGraph.nodesOf(kin).map(nameOf)).toEqual(["a", "b", "g"]);
  });

  it("selects the edges around a referent to a depth", () => {
    const links = [states("a", "father", "b"), states("b", "father", "c"), states("x", "friend", "y")];
    const words = RelationGraph.vocabulary(links);
    const all = RelationGraph.edges(sourcesOf(links), words);
    const near = RelationGraph.select(all, { around: { referent: id("a"), depth: 1 } }, words);
    expect(RelationGraph.nodesOf(near).map(nameOf)).toEqual(["a", "b"]);
    const far = RelationGraph.select(all, { around: { referent: id("a"), depth: 2 } }, words);
    expect(RelationGraph.nodesOf(far).map(nameOf)).toEqual(["a", "b", "c"]);
  });

  it("finds the mentions from the referent whose details hold the span, a memo's included, but not those of a pair a relation links", () => {
    const sources = sourcesOf([
      mention("inA", "b"), mention("inA", "c"), states("c", "father", "a"), mention("inPage", "d"), mention("inComment", "e"),
    ]);
    expect(RelationGraph.mentions(sources).map(text)).toEqual(["a-…->b", "memo-…->d"]);
  });

  it("finds the subject of a span from the details that hold it now, after its text moved to another document", () => {
    expect(RelationGraph.mentions(sourcesOf([mention("movedToA", "c")])).map(text)).toEqual(["a-…->c"]);
  });

  it("keeps the mentions that touch a referent of the chosen relations, and every mention with none chosen", () => {
    const links = [...family, states("b", "father", "g"), mention("inA", "b"), mention("inA", "x")];
    const sources = sourcesOf(links);
    const words = RelationGraph.vocabulary(links);
    const all = [...RelationGraph.edges(sources, words), ...RelationGraph.mentions(sources)];
    expect(RelationGraph.select(all, { relations: [id("kin")] }, words).map(text)).toEqual(["b-father->g", "~g-child->b", "a-…->b"]);
    expect(RelationGraph.select(all, {}, words).map(text)).toContain("a-…->x");
  });
});
