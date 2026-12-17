import type { DocumentState } from "@/core/domain/document/Document";
import type { DocumentId, ReferentId, SectionId } from "@/core/domain/id";
import type { LinkState } from "@/core/domain/link/Link";
import type { DiscoveryQuery } from "@/core/domain/readModel/DiscoveryIndex";
import type { RelationEdge, RelationSources } from "@/core/domain/readModel/RelationGraph";
import { relationKind, type ReferentState } from "@/core/domain/referent/Referent";
import type { SectionState } from "@/core/domain/section/Section";
import type { Target } from "@/shared/core/es/runtime/Command";

import { Referents, type Views } from "./Referents";

/** The label a relation is shown with when it is not defined, or its referent is not known. */
export const undefinedRelationLabel = "未定";

/** The relations among `all`: the referents of kind `relation`. */
const relationsOf = (all: readonly ReferentState[]): ReferentState[] => all.filter((it) => it.kind === relationKind);

/**
 * The relations among `all` a typed `text` may name, by label and alias as `Referents.candidates` matches them, or
 * every relation by label when `text` is blank.
 */
const candidates = (all: readonly ReferentState[], text: string): ReferentState[] => {
  const relations = relationsOf(all);
  if (text.trim() === "") return [...relations].sort((a, b) => a.label.localeCompare(b.label));
  return Referents.candidates(relations, text, { kinds: [relationKind] });
};

/** The queries whose answers are the links a map of `relations` is built from. */
const queriesOf = (relations: readonly ReferentId[]): DiscoveryQuery[] =>
  relations.flatMap((relation): DiscoveryQuery[] => [
    { kind: "linksLabeled", relation },
    { kind: "linksFrom", id: relation },
  ]);

/**
 * The streams that tell the subjects of `links`: for a link from text, its section, the section's document, and the
 * referent that document belongs to. Retaining them, until the list stops growing, lets `sourcesOf` find the subjects.
 */
const subjectChain = (views: Views, links: readonly LinkState[]): Target[] =>
  links.flatMap((link): Target[] => {
    if (link.source.kind !== "text") return [];
    const section = views.view({ kind: "section", id: link.source.section }) as SectionState | undefined;
    if (!section) return [{ kind: "section", id: link.source.section }];
    const document = views.view({ kind: "document", id: section.document }) as DocumentState | undefined;
    const chain: Target[] = [{ kind: "section", id: link.source.section }, { kind: "document", id: section.document }];
    return document?.parent.kind === "referent" ? [...chain, { kind: "referent", id: document.parent.id }] : chain;
  });

/** The sources of the relation graph over `links`, read from `views`. */
const sourcesOf = (views: Views, links: readonly LinkState[]): RelationSources => ({
  links,
  referent: (id: ReferentId) => views.view({ kind: "referent", id }) as ReferentState | undefined,
  section: (id: SectionId) => views.view({ kind: "section", id }) as SectionState | undefined,
  document: (id: DocumentId) => views.view({ kind: "document", id }) as DocumentState | undefined,
});

/** The label of `relation`, or `undefinedRelationLabel` when it is not defined or not known. */
const labelOf = (views: Views, relation: ReferentId | undefined): string =>
  (relation === undefined ? undefined : Referents.get(views, relation)?.label) ?? undefinedRelationLabel;

/**
 * An edge as text, such as `Aさん -(父親)-> Bさん`.
 * @example
 *   Relations.describe(views, edge); // "Bさん -(未定)-> Aさん"
 */
const describe = (views: Views, edge: RelationEdge): string => {
  const label = (id: ReferentId) => Referents.get(views, id)?.label ?? "(missing)";
  return `${label(edge.subject)} -(${labelOf(views, edge.relation)})-> ${label(edge.object)}`;
};

/** The edges of `edges` from or to `referent`, the ones from it first. */
const edgesOf = (referent: ReferentId, edges: readonly RelationEdge[]): RelationEdge[] => [
  ...edges.filter((edge) => edge.subject === referent),
  ...edges.filter((edge) => edge.object === referent && edge.subject !== referent),
];

/** Lookups of relations and the graph they make, over the streams a client holds. */
export const Relations = {
  relationsOf, candidates, queriesOf, subjectChain, sourcesOf, labelOf, describe, edgesOf,
};
