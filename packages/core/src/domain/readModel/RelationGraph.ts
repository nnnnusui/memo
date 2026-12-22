import { Details, type LinkId, type ReferentId, type TextChunkId } from "../id";
import type { LinkState } from "../model/Link";
import { type ReferentState } from "../model/Referent";
import { Placement } from "../editing/Placement";
import type { TextChunkState } from "../editing/TextChunk";
import { LinkKind, ReferentKind } from "../model/Vocabulary";

/**
 * What the graph is built from: links, and lookups of the referents and text chunks they name. A lookup gives
 * `undefined` for a stream it does not hold.
 */
export type RelationSources = {
  links: readonly LinkState[];
  referent: (id: ReferentId) => ReferentState | undefined;
  chunk: (id: TextChunkId) => TextChunkState | undefined;
};

/**
 * One edge of the graph, from `subject` to `object`, by `link`:
 *
 * - `stated`: "the `relation` of `subject` is `object`", as a link of kind `relation` states it; one edge per
 *   subject, relation and object, the first link's, when two clients state the same at once.
 * - `derived`: the inverse of a stated edge, with `relation` the inverse of `stated`, the relation of the link, or
 *   `undefined` when no inverse is defined.
 * - `mention`: the link is an annotation: a span in the details of `subject` refers to `object`, so the two are
 *   associated without saying how.
 */
export type RelationEdge
  = | { kind: "stated"; subject: ReferentId; object: ReferentId; relation: ReferentId; link: LinkId }
    | { kind: "derived"; subject: ReferentId; object: ReferentId; relation: ReferentId | undefined; stated: ReferentId; link: LinkId }
    | { kind: "mention"; subject: ReferentId; object: ReferentId; link: LinkId };

type StatedEdge = Extract<RelationEdge, { kind: "stated" }>;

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
 * details hold the span now, a memo's text included, found from the chunk it was selected in by where its start moved
 * to. A span in a comment's details has none.
 */
const subjectOf = (link: LinkState, sources: RelationSources): ReferentId | undefined => {
  const { source } = link;
  if (source.kind === "referent") return source.id;
  const { holder } = Placement.trail(source.chunk, source.start, (id) => sources.chunk(id)?.placement);
  const document = holder === undefined ? undefined : sources.chunk(holder)?.document;
  const owner = document === undefined ? undefined : Details.referentOf(document);
  if (owner === undefined) return undefined;
  return sources.referent(owner)?.kind === ReferentKind.comment ? undefined : owner;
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
    if (link.kind === LinkKind.inverseOf) {
      push(inverses, from, to);
      push(inverses, to, from);
    } else if (link.kind === LinkKind.subRelationOf && from !== to) {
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

/** The two referents `link` links, when it has a subject and a referent target, other than itself, neither deleted. */
const endsOf = (link: LinkState, sources: RelationSources): { subject: ReferentId; object: ReferentId } | undefined => {
  if (link.deleted || link.target.kind !== "referent") return undefined;
  const subject = subjectOf(link, sources);
  const object = link.target.id;
  if (subject === undefined || subject === object) return undefined;
  if (isDeleted(subject, sources) || isDeleted(object, sources)) return undefined;
  return { subject, object };
};

/** The edges the links of kind `relation` among `sources` state between two referents, one per triple. */
const statedEdges = (sources: RelationSources): StatedEdge[] => {
  const seen = new Set<string>();
  return sources.links.flatMap((link): StatedEdge[] => {
    if (link.kind !== LinkKind.relation || link.relation === undefined || link.source.kind !== "referent") return [];
    const ends = endsOf(link, sources);
    const key = ends && JSON.stringify([ends.subject, link.relation, ends.object]);
    if (!ends || key === undefined || seen.has(key)) return [];
    seen.add(key);
    return [{ kind: "stated", ...ends, relation: link.relation, link: link.id }];
  });
};

/**
 * The stated edges of `sources`, then the inverse of each that no stated edge already gives, by its relation or a
 * narrower one: Aさん -(父親)-> Bさん already gives Aさん -(親)-> Bさん. An inverse with no relation is left out when any
 * stated edge links its ends the same way, as that edge already says how they relate.
 * @example
 *   // Aさん -(父親)-> Bさん, by a link of kind relation; 父親 ⊂ 親, and 親 is the inverse of 子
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
      && (relation === undefined || edge.relation === relation || superRelations(edge.relation, words).includes(relation)));
  const derived = stated.flatMap((edge): RelationEdge[] => {
    const relation = inverse(edge.relation, words);
    if (states(edge.object, edge.subject, relation)) return [];
    return [{ kind: "derived", subject: edge.object, object: edge.subject, relation, stated: edge.relation, link: edge.link }];
  });
  return [...stated, ...derived];
};

/**
 * The mentions among the links of `sources`: annotations from a span in the details of a referent to another. A mention between two referents that a stated edge already links, either way, is left out, as
 * that edge says more.
 * @example
 *   // 「アプリケーション層」 annotated in the details of OSI参照モデル, with no relation
 *   RelationGraph.mentions(sources); // [{ kind: "mention", subject: osi, object: application, link }]
 */
const mentions = (sources: RelationSources): RelationEdge[] => {
  const stated = statedEdges(sources);
  const linked = (a: ReferentId, b: ReferentId) =>
    stated.some((edge) => (edge.subject === a && edge.object === b) || (edge.subject === b && edge.object === a));
  return sources.links.flatMap((link): RelationEdge[] => {
    if (link.kind !== LinkKind.refersTo || link.source.kind !== "text") return [];
    const ends = endsOf(link, sources);
    return ends && !linked(ends.subject, ends.object) ? [{ kind: "mention", ...ends, link: link.id }] : [];
  });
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
 * 血縁. A mention states no relation, so with relations chosen it is kept when it touches a referent their edges draw:
 * what the referents of a family tree mention, but not the mentions among concepts elsewhere.
 */
const select = (all: readonly RelationEdge[], selection: RelationSelection, words: RelationVocabulary): RelationEdge[] => {
  const chosen = selection.relations && new Set(selection.relations.flatMap((relation) => subRelations(relation, words)));
  const isChosen = (edge: RelationEdge): boolean => {
    if (!chosen || edge.kind === "mention") return true;
    const from = edge.kind === "derived" ? edge.stated : edge.relation;
    return chosen.has(from) || (edge.relation !== undefined && chosen.has(edge.relation));
  };
  const related = all.filter((edge) => edge.kind !== "mention" && isChosen(edge));
  const drawn = new Set(nodesOf(related));
  const kept = all.filter((edge) =>
    edge.kind === "mention" ? !chosen || drawn.has(edge.subject) || drawn.has(edge.object) : isChosen(edge));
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
export const RelationGraph = {
  subjectOf, vocabulary, inverse, subRelations, superRelations, edges, mentions, select, nodesOf,
};
