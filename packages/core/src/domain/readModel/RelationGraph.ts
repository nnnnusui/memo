import type { DocumentState } from "../document/Document";
import type { DocumentId, LinkId, ReferentId, SectionId } from "../id";
import type { LinkState } from "../link/Link";
import { inverseOf, subRelationOf } from "../link/LinkKind";
import { commentKind, type ReferentState } from "../referent/Referent";
import type { SectionState } from "../section/Section";

/**
 * What the graph is built from: links, and lookups of the referents, sections and documents they name. A lookup gives
 * `undefined` for a stream it does not hold.
 */
export type RelationSources = {
  links: readonly LinkState[];
  referent: (id: ReferentId) => ReferentState | undefined;
  section: (id: SectionId) => SectionState | undefined;
  document: (id: DocumentId) => DocumentState | undefined;
};

/**
 * One edge of the graph, read as "the `relation` of `subject` is `object`". A stated edge is what `link` states; a
 * derived one is its inverse, with `relation` the inverse of `stated`, or `undefined` when no inverse is defined.
 * `stated` is the relation of the link either way.
 */
export type RelationEdge = {
  subject: ReferentId;
  object: ReferentId;
  relation: ReferentId | undefined;
  stated: ReferentId;
  link: LinkId;
  derived: boolean;
};

/**
 * The properties of the relations: the inverses of each, both ways, and the relations each is a sub-relation of. Built
 * from the links of the kinds `inverseOf` and `subRelationOf` between referents.
 */
export type RelationVocabulary = {
  inverses: ReadonlyMap<ReferentId, readonly ReferentId[]>;
  supers: ReadonlyMap<ReferentId, readonly ReferentId[]>;
  subs: ReadonlyMap<ReferentId, readonly ReferentId[]>;
};

const push = <K, V>(map: Map<K, V[]>, key: K, value: V) => {
  const list = map.get(key) ?? [];
  if (!list.includes(value)) list.push(value);
  map.set(key, list);
};

/**
 * The referent a link states its relation from: its source referent, or for a span of text, the referent whose
 * details hold the span. A span in a document of a workspace, or in a comment's details, has none.
 */
const subjectOf = (link: LinkState, sources: RelationSources): ReferentId | undefined => {
  const { source } = link;
  if (source.kind === "referent") return source.id;
  if (source.kind !== "text") return undefined;
  const document = sources.section(source.section)?.document;
  const parent = document === undefined ? undefined : sources.document(document)?.parent;
  if (parent?.kind !== "referent") return undefined;
  return sources.referent(parent.id)?.kind === commentKind ? undefined : parent.id;
};

/** The vocabulary that the links among `links` of the kinds `inverseOf` and `subRelationOf` define. */
const vocabulary = (links: readonly LinkState[]): RelationVocabulary => {
  const inverses = new Map<ReferentId, ReferentId[]>();
  const supers = new Map<ReferentId, ReferentId[]>();
  const subs = new Map<ReferentId, ReferentId[]>();
  for (const link of links) {
    if (link.deleted || link.source.kind !== "referent" || link.target.kind !== "referent") continue;
    const from = link.source.id;
    const to = link.target.id;
    if (link.kind === inverseOf) {
      push(inverses, from, to);
      push(inverses, to, from);
    } else if (link.kind === subRelationOf && from !== to) {
      push(supers, from, to);
      push(subs, to, from);
    }
  }
  return { inverses, supers, subs };
};

/**
 * Visits `start` and the relations reached from it through `next`, nearest first, each once, so a cycle ends.
 * `visit` returns a value to stop with it.
 */
const breadthFirst = <T>(
  start: ReferentId,
  next: (relation: ReferentId) => readonly ReferentId[],
  visit: (relation: ReferentId) => T | undefined,
): T | undefined => {
  const seen = new Set<ReferentId>([start]);
  let level = [start];
  while (level.length > 0) {
    for (const relation of level) {
      const found = visit(relation);
      if (found !== undefined) return found;
    }
    level = level.flatMap(next).filter((relation) => !seen.has(relation) && seen.add(relation));
  }
  return undefined;
};

/**
 * The inverse of `relation`: the first one it is `inverseOf`, or else the inverse of the nearest relation it is a
 * sub-relation of, so 父親 ⊂ 親 ⇔ 子 gives 子. `undefined` when none of them has an inverse.
 */
const inverse = (relation: ReferentId, vocabulary: RelationVocabulary): ReferentId | undefined =>
  breadthFirst(relation, (it) => vocabulary.supers.get(it) ?? [], (it) => vocabulary.inverses.get(it)?.[0]);

/** `relation` and every relation that is a sub-relation of it, through any number of steps. */
const subRelations = (relation: ReferentId, vocabulary: RelationVocabulary): ReferentId[] => {
  const found: ReferentId[] = [];
  breadthFirst(relation, (it) => vocabulary.subs.get(it) ?? [], (it) => void found.push(it));
  return found;
};

/** The relations `relation` is a sub-relation of, nearest first, without itself. */
const superRelations = (relation: ReferentId, vocabulary: RelationVocabulary): ReferentId[] => {
  const found: ReferentId[] = [];
  breadthFirst(relation, (it) => vocabulary.supers.get(it) ?? [], (it) => void found.push(it));
  return found.slice(1);
};

/** Whether the referent `id` is known to be deleted; a referent the sources do not hold may still exist. */
const isDeleted = (id: ReferentId, sources: RelationSources): boolean => sources.referent(id)?.deleted === true;

/** The edges the links of `sources` state: those with a relation, a referent as their target, and a subject. */
const statedEdges = (sources: RelationSources): RelationEdge[] =>
  sources.links.flatMap((link): RelationEdge[] => {
    if (link.deleted || link.relation === undefined || link.target.kind !== "referent") return [];
    const subject = subjectOf(link, sources);
    const object = link.target.id;
    if (subject === undefined || subject === object) return [];
    if (isDeleted(subject, sources) || isDeleted(object, sources)) return [];
    return [{ subject, object, relation: link.relation, stated: link.relation, link: link.id, derived: false }];
  });

/**
 * The stated edges of `sources`, then the inverse of each that no stated edge already gives, by its relation or a
 * narrower one: Aさん -(父親)-> Bさん already gives Aさん -(親)-> Bさん. An inverse with no relation is left out when any
 * stated edge links its ends the same way, as that edge already says how they relate.
 * @example
 *   // In the details of Aさん, 「B」 linked to Bさん with 父親; 父親 ⊂ 親, and 親 is the inverse of 子
 *   RelationGraph.edges(sources);
 *   // [{ subject: a, relation: father, object: b, derived: false }, { subject: b, relation: child, object: a, derived: true }]
 */
const edges = (sources: RelationSources, words: RelationVocabulary = vocabulary(sources.links)): RelationEdge[] => {
  const stated = statedEdges(sources);
  /** Whether a stated edge from `subject` to `object` says `relation`, or something narrower; any one, without it. */
  const states = (subject: ReferentId, object: ReferentId, relation: ReferentId | undefined) =>
    stated.some((edge) =>
      edge.subject === subject
      && edge.object === object
      && (relation === undefined || edge.stated === relation || superRelations(edge.stated, words).includes(relation)));
  const derived = stated.flatMap((edge): RelationEdge[] => {
    const relation = inverse(edge.stated, words);
    if (states(edge.object, edge.subject, relation)) return [];
    return [{ ...edge, subject: edge.object, object: edge.subject, relation, derived: true }];
  });
  return [...stated, ...derived];
};

/** Which edges a map draws: of the given relations and their sub-relations, around a referent to a depth. */
export type RelationSelection = {
  /** The relations to draw, with their sub-relations; every relation when left out. */
  relations?: readonly ReferentId[];
  /** The referent to start from, and how many edges away to go. Every edge when left out. */
  around?: { referent: ReferentId; depth: number };
};

/**
 * The edges of `all` that `selection` draws. A derived edge is drawn when its relation or the relation it is derived
 * from is selected, so a family tree drawn over 血縁 shows 子 derived from 父親 even if 子 is not a sub-relation of
 * 血縁.
 */
const select = (all: readonly RelationEdge[], selection: RelationSelection, words: RelationVocabulary): RelationEdge[] => {
  const chosen = selection.relations && new Set(selection.relations.flatMap((relation) => subRelations(relation, words)));
  const kept = chosen
    ? all.filter((edge) => chosen.has(edge.stated) || (edge.relation !== undefined && chosen.has(edge.relation)))
    : [...all];
  if (!selection.around) return kept;
  const { referent, depth } = selection.around;
  const reached = new Set<ReferentId>([referent]);
  let frontier = new Set<ReferentId>([referent]);
  for (let step = 0; step < depth && frontier.size > 0; step++) {
    const next = new Set<ReferentId>();
    for (const edge of kept) {
      for (const [from, to] of [[edge.subject, edge.object], [edge.object, edge.subject]] as const) {
        if (frontier.has(from) && !reached.has(to)) next.add(to);
      }
    }
    for (const id of next) reached.add(id);
    frontier = next;
  }
  return kept.filter((edge) => reached.has(edge.subject) && reached.has(edge.object));
};

/** The referents that `edges` link, in the order they first appear. */
const nodesOf = (edges: readonly RelationEdge[]): ReferentId[] => [...new Set(edges.flatMap((edge) => [edge.subject, edge.object]))];

/**
 * The relations between referents that links state, with the inverses derived from the properties of the relations.
 * Pure functions over the states of streams, so a client builds the graph from what it holds.
 */
export const RelationGraph = { subjectOf, vocabulary, inverse, subRelations, superRelations, edges, select, nodesOf };
