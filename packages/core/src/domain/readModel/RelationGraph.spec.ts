import { describe, expect, it } from "vitest";

import type { DocumentState } from "../document/Document";
import { DocumentId, LinkId, PieceId, ReferentId, SectionId, WorkspaceId } from "../id";
import type { LinkEnd, LinkState } from "../link/Link";
import { inverseOf, refersTo, relation, subRelationOf } from "../link/LinkKind";
import type { ReferentState } from "../referent/Referent";
import type { SectionState } from "../section/Section";
import { RelationGraph, type RelationEdge, type RelationSources } from "./RelationGraph";

const id = ReferentId.from;
const workspace = WorkspaceId.from("w");
const end = (referent: string): LinkEnd => ({ kind: "referent", id: id(referent) });
const char = { piece: PieceId.from("p"), offset: 0 };

let next = 0;
const link = (kind: string, source: LinkEnd, target: LinkEnd, extra: Partial<LinkState> = {}): LinkState =>
  ({ id: LinkId.from(`l${next++}`), kind, source, target, deleted: false, ...extra });

/** A link between two relations: `inverseOf` or `subRelationOf`. */
const property = (kind: string, from: string, to: string) => link(kind, end(from), end(to));
/** A link from `subject` to `object` stating `label`. */
const states = (subject: string, label: string, object: string) => link(relation, end(subject), end(object), { relation: id(label) });
/** A mention in the section `section`, stating `label` of the referent its document belongs to. */
const mention = (section: string, label: string, object: string) =>
  link(refersTo, { kind: "text", section: SectionId.from(section), start: char, end: char }, end(object), { relation: id(label) });

/**
 * The sources of `links`, where the section `inA` is in the details of Aさん, `inPage` in a page of the workspace and
 * `inComment` in the details of a comment.
 */
const sourcesOf = (links: LinkState[], deleted: string[] = []): RelationSources => {
  const referent = (key: string, kind = "topic"): ReferentState =>
    ({ id: id(key), kind, label: key, parent: { kind: "workspace", id: workspace }, aliases: {}, deleted: deleted.includes(key) });
  const sections: Record<string, string> = { inA: "detailsOfA", inPage: "page", inComment: "detailsOfComment" };
  const documents: Record<string, DocumentState["parent"]> = {
    detailsOfA: { kind: "referent", id: id("a") },
    page: { kind: "workspace", id: workspace },
    detailsOfComment: { kind: "referent", id: id("comment") },
  };
  return {
    links,
    referent: (key) => (key === "comment" ? referent(key, "comment") : referent(key)),
    section: (key): SectionState | undefined => {
      const document = sections[key];
      return document ? { id: key, document: DocumentId.from(document), placement: [] } : undefined;
    },
    document: (key): DocumentState | undefined => {
      const parent = documents[key];
      return parent ? { id: key, title: key, parent, sections: [] } : undefined;
    },
  };
};

/** The edges as `subject -(relation)-> object`, derived ones marked with `~`, and `?` for an undefined relation. */
const show = (sources: RelationSources) =>
  RelationGraph.edges(sources).map(text);

/** An edge as `subject -(relation)-> object`, derived ones marked with `~`, `?` for an undefined relation, `…` for a mention. */
const text = (edge: RelationEdge) => {
  const relation = edge.kind === "mention" ? "…" : edge.relation ?? "?";
  return `${edge.kind === "derived" ? "~" : ""}${edge.subject}-${relation}->${edge.object}`;
};

const family = [
  property(subRelationOf, "father", "parent"),
  property(subRelationOf, "mother", "parent"),
  property(subRelationOf, "parent", "kin"),
  property(inverseOf, "parent", "child"),
];

describe("RelationGraph", () => {
  it("states a relation from the referent whose details hold the span", () => {
    expect(show(sourcesOf([...family, mention("inA", "father", "b")]))).toEqual(["a-father->b", "~b-child->a"]);
  });

  it("states nothing from a span with no subject: in a page of the workspace, or in a comment", () => {
    expect(show(sourcesOf([mention("inPage", "father", "b"), mention("inComment", "father", "b")]))).toEqual([]);
  });

  it("derives an inverse through the nearest super-relation with one, or leaves it undefined", () => {
    expect(show(sourcesOf([...family, states("a", "mother", "m")]))).toEqual(["a-mother->m", "~m-child->a"]);
    expect(show(sourcesOf([states("a", "school", "u")]))).toEqual(["a-school->u", "~u-?->a"]);
  });

  it("reads inverseOf both ways, and a relation that is its own inverse as symmetric", () => {
    expect(show(sourcesOf([...family, states("c", "child", "a")]))).toEqual(["c-child->a", "~a-parent->c"]);
    expect(show(sourcesOf([property(inverseOf, "sibling", "sibling"), states("a", "sibling", "c")])))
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
    const words = RelationGraph.vocabulary([property(subRelationOf, "x", "y"), property(subRelationOf, "y", "x")]);
    expect(RelationGraph.inverse(id("x"), words)).toBeUndefined();
    expect(RelationGraph.subRelations(id("x"), words)).toEqual(["x", "y"]);
    expect(RelationGraph.superRelations(id("x"), words)).toEqual(["y"]);
  });

  it("selects the edges of a relation and its sub-relations, and the inverses derived from them", () => {
    const links = [...family, states("a", "father", "b"), states("a", "friend", "f"), states("b", "mother", "g")];
    const sources = sourcesOf(links);
    const words = RelationGraph.vocabulary(links);
    const kin = RelationGraph.select(RelationGraph.edges(sources, words), { relations: [id("kin")] }, words);
    expect(kin.map(text))
      .toEqual(["a-father->b", "b-mother->g", "~b-child->a", "~g-child->b"]);
    expect(RelationGraph.nodesOf(kin)).toEqual(["a", "b", "g"]);
  });

  it("selects the edges around a referent to a depth", () => {
    const links = [states("a", "father", "b"), states("b", "father", "c"), states("x", "friend", "y")];
    const words = RelationGraph.vocabulary(links);
    const all = RelationGraph.edges(sourcesOf(links), words);
    const near = RelationGraph.select(all, { around: { referent: id("a"), depth: 1 } }, words);
    expect(RelationGraph.nodesOf(near)).toEqual(["a", "b"]);
    const far = RelationGraph.select(all, { around: { referent: id("a"), depth: 2 } }, words);
    expect(RelationGraph.nodesOf(far)).toEqual(["a", "b", "c"]);
  });

  it("finds the mentions that state no relation, from the referent whose details hold the span", () => {
    const plain = (section: string, object: string) =>
      link(refersTo, { kind: "text", section: SectionId.from(section), start: char, end: char }, end(object));
    const sources = sourcesOf([plain("inA", "b"), plain("inA", "c"), mention("inA", "father", "c"), plain("inPage", "d")]);
    expect(RelationGraph.mentions(sources).map(text)).toEqual(["a-…->b"]);
  });

  it("keeps the mentions that touch a referent of the chosen relations, and every mention with none chosen", () => {
    const plain = (object: string) =>
      link(refersTo, { kind: "text", section: SectionId.from("inA"), start: char, end: char }, end(object));
    const links = [...family, states("b", "father", "g"), plain("b"), plain("x")];
    const sources = sourcesOf(links);
    const words = RelationGraph.vocabulary(links);
    const all = [...RelationGraph.edges(sources, words), ...RelationGraph.mentions(sources)];
    expect(RelationGraph.select(all, { relations: [id("kin")] }, words).map(text)).toEqual(["b-father->g", "~g-child->b", "a-…->b"]);
    expect(RelationGraph.select(all, {}, words).map(text)).toContain("a-…->x");
  });
});
