import type { DocumentState } from "@/core/domain/document/Document";
import type { DocumentId, ReferentId, TextChunkId } from "@/core/domain/id";
import type { LinkState } from "@/core/domain/link/Link";
import { inverseOf, relation as relationLink, subRelationOf } from "@/core/domain/link/LinkKind";
import type { DiscoveryQuery } from "@/core/domain/readModel/DiscoveryIndex";
import {
  RelationGraph, type RelationEdge, type RelationSources, type RelationVocabulary,
} from "@/core/domain/readModel/RelationGraph";
import { commentKind, isRelation, memoKind, topicKind, type ReferentState } from "@/core/domain/referent/Referent";
import type { TextChunkState } from "@/core/domain/textChunk/TextChunk";
import type { Target } from "@/shared/core/es/runtime/Command";
import type { LayerEdge } from "@/web/graph/Layout";

import { Referents, type Views } from "./Referents";

/** The label a relation is shown with when it is not defined, or its referent is not known. */
export const undefinedRelationLabel = "未定";

/** The label of a mention, which states no relation: the span refers to the referent. */
export const mentionLabel = "言及";

/** The relations among `all`: the topics marked as relations. */
const relationsOf = (all: readonly ReferentState[]): ReferentState[] => all.filter(isRelation);

/**
 * The relations among `all` a typed `text` may name, by label and alias as `Referents.candidates` matches them, or
 * every relation by label when `text` is blank.
 */
const candidates = (all: readonly ReferentState[], text: string): ReferentState[] => {
  const relations = relationsOf(all);
  if (text.trim() === "") return [...relations].sort((a, b) => Referents.nameOf(a).localeCompare(Referents.nameOf(b)));
  return Referents.candidates(relations, text, { kinds: [topicKind] });
};

/**
 * The queries whose answers are the links that may mention `referents`: every link to each of them. A map drawing
 * mentions watches these besides those of `queriesOf`, as a mention is labeled with no relation.
 */
const mentionQueriesOf = (referents: readonly ReferentId[]): DiscoveryQuery[] =>
  referents.map((id): DiscoveryQuery => ({ kind: "linksTo", id }));

/** The queries whose answers are the links a map of `relations` is built from. */
const queriesOf = (relations: readonly ReferentId[]): DiscoveryQuery[] =>
  relations.flatMap((relation): DiscoveryQuery[] => [
    { kind: "linksLabeled", relation },
    { kind: "linksFrom", id: relation },
  ]);

/**
 * The streams that tell the subjects of `links`: for a link from text, its text chunk, the text chunk's document, and the
 * referent that document belongs to. Retaining them, until the list stops growing, lets `sourcesOf` find the subjects.
 */
const subjectChain = (views: Views, links: readonly LinkState[]): Target[] =>
  links.flatMap((link): Target[] => {
    if (link.source.kind !== "text") return [];
    const chunk = views.view({ kind: "textChunk", id: link.source.chunk }) as TextChunkState | undefined;
    if (!chunk) return [{ kind: "textChunk", id: link.source.chunk }];
    const document = views.view({ kind: "document", id: chunk.document }) as DocumentState | undefined;
    const chain: Target[] = [{ kind: "textChunk", id: link.source.chunk }, { kind: "document", id: chunk.document }];
    return document?.parent.kind === "referent" ? [...chain, { kind: "referent", id: document.parent.id }] : chain;
  });

/** The sources of the relation graph over `links`, read from `views`. */
const sourcesOf = (views: Views, links: readonly LinkState[]): RelationSources => ({
  links,
  referent: (id: ReferentId) => views.view({ kind: "referent", id }) as ReferentState | undefined,
  chunk: (id: TextChunkId) => views.view({ kind: "textChunk", id }) as TextChunkState | undefined,
  document: (id: DocumentId) => views.view({ kind: "document", id }) as DocumentState | undefined,
});

/**
 * Whether a link among `links` already states `relation` from `subject` to `object`, so that stating it again would
 * only add a duplicate.
 */
const states = (links: readonly LinkState[], subject: ReferentId, relation: ReferentId, object: ReferentId): boolean =>
  links.some((link) =>
    !link.deleted
    && link.kind === relationLink
    && link.relation === relation
    && link.source.kind === "referent" && link.source.id === subject
    && link.target.kind === "referent" && link.target.id === object);

/**
 * The links among `links` that use `relation`: those labeled with it, and those that define its properties, its
 * inverse or a broader or narrower relation. A topic is unmarked as a relation only once none is left, so no link is
 * labeled with a referent that is not a relation.
 */
const usesOf = (relation: ReferentId, links: readonly LinkState[]): { labeled: LinkState[]; properties: LinkState[] } => {
  const live = links.filter((link) => !link.deleted);
  const touches = (link: LinkState) =>
    (link.source.kind === "referent" && link.source.id === relation) || (link.target.kind === "referent" && link.target.id === relation);
  return {
    labeled: live.filter((link) => link.kind === relationLink && link.relation === relation),
    properties: live.filter((link) => (link.kind === inverseOf || link.kind === subRelationOf) && touches(link)),
  };
};

/** The label of `relation`, or `undefinedRelationLabel` when it is not defined or not known. */
const labelOf = (views: Views, relation: ReferentId | undefined): string =>
  (relation === undefined ? undefined : Referents.nameOfId(views, relation)) ?? undefinedRelationLabel;

/**
 * An edge as text, such as `Aさん -(父親)-> Bさん`.
 * @example
 *   Relations.describe(views, edge); // "Bさん -(未定)-> Aさん"
 */
const describe = (views: Views, edge: RelationEdge): string => {
  const label = (id: ReferentId) => Referents.nameOfId(views, id) ?? "(missing)";
  return `${label(edge.subject)} -(${edgeLabelOf(views, edge)})-> ${label(edge.object)}`;
};

/** The label `edge` is drawn with: its relation, `undefinedRelationLabel` for an inverse not defined, `mentionLabel` for a mention. */
const edgeLabelOf = (views: Views, edge: RelationEdge): string =>
  (edge.kind === "mention" ? mentionLabel : labelOf(views, edge.relation));

/** The edges of `edges` from or to `referent`, the ones from it first. */
const edgesOf = (referent: ReferentId, edges: readonly RelationEdge[]): RelationEdge[] => [
  ...edges.filter((edge) => edge.subject === referent),
  ...edges.filter((edge) => edge.object === referent && edge.subject !== referent),
];

/** The kinds of referent no relation is stated from, by the text of their details. */
const noRelationFrom: readonly string[] = [commentKind, memoKind];

/**
 * The referent a relation stated in `chunk` is from: the one whose details the text chunk is in, as far as the
 * streams up to it are known. `undefined` for a text chunk of a memo or of a comment's details: a memo is the subject of
 * its mentions, but states no relation.
 */
const subjectOfChunk = (views: Views, chunk: TextChunkId): ReferentId | undefined => {
  const state = views.view({ kind: "textChunk", id: chunk }) as TextChunkState | undefined;
  const document = state && (views.view({ kind: "document", id: state.document }) as DocumentState | undefined);
  if (document?.parent.kind !== "referent") return undefined;
  const subject = views.view({ kind: "referent", id: document.parent.id }) as ReferentState | undefined;
  return subject && !noRelationFrom.includes(subject.kind) ? subject.id : undefined;
};

/**
 * The layers of a map drawn as a hierarchy of `upward`, such as 親 for a family tree: the object of an edge of `upward`
 * or a sub-relation of it is drawn above its subject, as Bさん above Aさん for Aさん -(父親)-> Bさん; the subject of an
 * edge of its inverse, above its object; and the ends of an edge of a symmetric relation, such as 兄弟, on one layer.
 */
const layersOf = (edges: readonly RelationEdge[], upward: ReferentId, words: RelationVocabulary): LayerEdge[] => {
  const up = new Set(RelationGraph.subRelations(upward, words));
  const inverse = RelationGraph.inverse(upward, words);
  const down = new Set(inverse === undefined ? [] : RelationGraph.subRelations(inverse, words));
  return edges.flatMap((edge): LayerEdge[] => {
    if (edge.kind === "mention" || edge.relation === undefined) return [];
    const { relation, subject, object } = edge;
    if (words.inverses.get(relation)?.includes(relation)) return [{ kind: "same", from: subject, to: object }];
    if (up.has(relation)) return [{ kind: "above", upper: object, lower: subject }];
    if (down.has(relation)) return [{ kind: "above", upper: subject, lower: object }];
    return [];
  });
};

/**
 * `edges` without those that touch a referent of one of `kinds` among `referents`, such as the mentions a memo makes,
 * which a map leaves out unless asked for.
 */
const withoutKinds = (edges: readonly RelationEdge[], referents: readonly ReferentState[], kinds: readonly string[]): RelationEdge[] => {
  const out = new Set(referents.filter((referent) => kinds.includes(referent.kind)).map((referent) => referent.id));
  return edges.filter((edge) => !out.has(edge.subject) && !out.has(edge.object));
};

/** Lookups of relations and the graph they make, over the streams a client holds. */
export const Relations = {
  relationsOf, candidates, queriesOf, mentionQueriesOf, subjectChain, sourcesOf, states, usesOf, labelOf, edgeLabelOf, describe, edgesOf,
  subjectOfChunk, layersOf, withoutKinds,
};
