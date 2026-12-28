import { Details, type ReferentId, type TextChunkId } from "@/core/domain/id";
import type { LinkState } from "@/core/domain/model/Link";
import type { DiscoveryQuery } from "@/core/domain/readModel/DiscoveryIndex";
import {
  RelationGraph, type RelationEdge, type RelationSources, type RelationVocabulary,
} from "@/core/domain/readModel/RelationGraph";
import { isRelation, type ReferentState } from "@/core/domain/model/Referent";
import { Placement } from "@/core/domain/editing/Placement";
import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import type { Target } from "@/shared/core/es/runtime/Command";
import type { LayerEdge } from "@/web/graph/Layout";

import { Referents, type Views } from "./Referents";
import { LinkKind, ReferentKind } from "@/core/domain/model/Vocabulary";

/** For a relation that is not defined, or whose referent is not known. */
export const undefinedRelationLabel = "未定";

export const mentionLabel = "言及";

const relationsOf = (all: readonly ReferentState[]): ReferentState[] => all.filter(isRelation);

/** Every relation by label when `text` is blank. */
const candidates = (all: readonly ReferentState[], text: string): ReferentState[] => {
  const relations = relationsOf(all);
  if (text.trim() === "") return [...relations].sort((a, b) => Referents.nameOf(a).localeCompare(Referents.nameOf(b)));
  return Referents.candidates(relations, text, { kinds: [ReferentKind.topic] });
};

/** Every link to each of `referents`, as a mention is labeled with no relation. */
const mentionQueriesOf = (referents: readonly ReferentId[]): DiscoveryQuery[] =>
  referents.map((id): DiscoveryQuery => ({ kind: "linksTo", id }));

const queriesOf = (relations: readonly ReferentId[]): DiscoveryQuery[] =>
  relations.flatMap((relation): DiscoveryQuery[] => [
    { kind: "linksLabeled", relation },
    { kind: "linksFrom", id: relation },
  ]);

/**
 * As far as they are known: for a link from text, the text chunks that its span was moved through and the referent
 * whose details hold the last. Retaining them, until the list stops growing, lets `sourcesOf` find the subjects.
 */
const subjectChain = (views: Views, links: readonly LinkState[]): Target[] =>
  links.flatMap((link): Target[] => {
    if (link.source.kind !== "text") return [];
    const chunkOf = (id: TextChunkId) => views.view({ kind: "textChunk", id }) as TextChunkState | undefined;
    const { chunks, holder } = Placement.trail(link.source.chunk, link.source.start, (id) => chunkOf(id)?.placement);
    const trail = chunks.map((id): Target => ({ kind: "textChunk", id }));
    const document = holder === undefined ? undefined : chunkOf(holder)?.document;
    const owner = document === undefined ? undefined : Details.referentOf(document);
    return owner ? [...trail, { kind: "referent", id: owner }] : trail;
  });

const sourcesOf = (views: Views, links: readonly LinkState[]): RelationSources => ({
  links,
  referent: (id: ReferentId) => views.view({ kind: "referent", id }) as ReferentState | undefined,
  chunk: (id: TextChunkId) => views.view({ kind: "textChunk", id }) as TextChunkState | undefined,
});

/** Stating the relation again would only add a duplicate. */
const states = (links: readonly LinkState[], subject: ReferentId, relation: ReferentId, object: ReferentId): boolean =>
  links.some((link) =>
    !link.deleted
    && link.kind === LinkKind.relation
    && link.relation === relation
    && link.source.kind === "referent" && link.source.id === subject
    && link.target.kind === "referent" && link.target.id === object);

/**
 * `labeled` state the relation, and `properties` define its inverse, or a broader or narrower relation. A topic is to
 * be unmarked as a relation only once there are none.
 */
const usesOf = (relation: ReferentId, links: readonly LinkState[]): { labeled: LinkState[]; properties: LinkState[] } => {
  const live = links.filter((link) => !link.deleted);
  const touches = (link: LinkState) =>
    (link.source.kind === "referent" && link.source.id === relation) || (link.target.kind === "referent" && link.target.id === relation);
  return {
    labeled: live.filter((link) => link.kind === LinkKind.relation && link.relation === relation),
    properties: live.filter((link) => (link.kind === LinkKind.inverseOf || link.kind === LinkKind.subRelationOf) && touches(link)),
  };
};

const labelOf = (views: Views, relation: ReferentId | undefined): string =>
  (relation === undefined ? undefined : Referents.nameOfId(views, relation)) ?? undefinedRelationLabel;

/**
 * @example
 *   Relations.describe(views, edge); // "Bさん -(未定)-> Aさん"
 */
const describe = (views: Views, edge: RelationEdge): string => {
  const label = (id: ReferentId) => Referents.nameOfId(views, id) ?? "(missing)";
  return `${label(edge.subject)} -(${edgeLabelOf(views, edge)})-> ${label(edge.object)}`;
};

const edgeLabelOf = (views: Views, edge: RelationEdge): string =>
  (edge.kind === "mention" ? mentionLabel : labelOf(views, edge.relation));

/** The ones from `referent` first. */
const edgesOf = (referent: ReferentId, edges: readonly RelationEdge[]): RelationEdge[] => [
  ...edges.filter((edge) => edge.subject === referent),
  ...edges.filter((edge) => edge.object === referent && edge.subject !== referent),
];

/** By the text of their details. */
const noRelationFrom: readonly string[] = [ReferentKind.comment, ReferentKind.memo];

/**
 * `undefined` in a memo or in the details of a comment: a memo is the subject of its mentions, but states no relation.
 */
const subjectOfChunk = (views: Views, chunk: TextChunkId): ReferentId | undefined => {
  const state = views.view({ kind: "textChunk", id: chunk }) as TextChunkState | undefined;
  const owner = state && Details.referentOf(state.document);
  if (owner === undefined) return undefined;
  const subject = views.view({ kind: "referent", id: owner }) as ReferentState | undefined;
  return subject && !noRelationFrom.includes(subject.kind) ? subject.id : undefined;
};

/**
 * For a map drawn as a hierarchy of `upward`, such as 親 for a family tree: the object of an edge of `upward` or a
 * sub-relation of it is drawn above its subject, as Bさん above Aさん for Aさん -(父親)-> Bさん; the subject of an edge of its
 * inverse, above its object; and the ends of an edge of a symmetric relation, such as 兄弟, on one layer.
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

/** Leaves out the edges that touch a referent of one of `kinds`. */
const withoutKinds = (edges: readonly RelationEdge[], referents: readonly ReferentState[], kinds: readonly string[]): RelationEdge[] => {
  const out = new Set(referents.filter((referent) => kinds.includes(referent.kind)).map((referent) => referent.id));
  return edges.filter((edge) => !out.has(edge.subject) && !out.has(edge.object));
};

export const Relations = {
  relationsOf, candidates, queriesOf, mentionQueriesOf, subjectChain, sourcesOf, states, usesOf, labelOf, edgeLabelOf, describe, edgesOf,
  subjectOfChunk, layersOf, withoutKinds,
};
