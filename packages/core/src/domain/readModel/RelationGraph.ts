import { Details, type LinkId, type ReferentId, type TextChunkId } from "../id";
import type { LinkState } from "../model/Link";
import { type ReferentState } from "../model/Referent";
import { Placement } from "../editing/Placement";
import type { TextChunkState } from "../editing/TextChunk";
import { LinkKind, ReferentKind } from "../model/Vocabulary";

/** A lookup gives `undefined` for a stream that it does not hold. */
export type RelationSources = {
  links: readonly LinkState[];
  referent: (id: ReferentId) => ReferentState | undefined;
  chunk: (id: TextChunkId) => TextChunkState | undefined;
};

/**
 * - `stated`: one edge per subject, relation and object, as two clients may state the same at once.
 * - `derived`: `relation` is the inverse of `stated`, the relation of the link, or `undefined` when none is defined.
 */
export type RelationEdge
  = | { kind: "stated"; subject: ReferentId; object: ReferentId; relation: ReferentId; link: LinkId }
    | { kind: "derived"; subject: ReferentId; object: ReferentId; relation: ReferentId | undefined; stated: ReferentId; link: LinkId }
    | { kind: "mention"; subject: ReferentId; object: ReferentId; link: LinkId };

type StatedEdge = Extract<RelationEdge, { kind: "stated" }>;

/** `inverses` holds each pair both ways. */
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

/** A span is followed to where its start moved to. One in a comment has no subject. */
const subjectOf = (link: LinkState, sources: RelationSources): ReferentId | undefined => {
  const { source } = link;
  if (source.kind === "referent") return source.id;
  const { holder } = Placement.trail(source.chunk, source.start, (id) => sources.chunk(id)?.placement);
  const document = holder === undefined ? undefined : sources.chunk(holder)?.document;
  const owner = document === undefined ? undefined : Details.referentOf(document);
  if (owner === undefined) return undefined;
  return sources.referent(owner)?.kind === ReferentKind.comment ? undefined : owner;
};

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

/** Nearest first, each once, so that a cycle ends. `visit` returns a value to stop with it. */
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

/** That of the nearest relation it is a sub-relation of when it has none of its own, so 父親 ⊂ 親 ⇔ 子 gives 子. */
const inverse = (relation: ReferentId, vocabulary: RelationVocabulary): ReferentId | undefined =>
  breadthFirst(relation, (it) => vocabulary.supers.get(it) ?? [], (it) => vocabulary.inverses.get(it)?.[0]);

const subRelations = (relation: ReferentId, vocabulary: RelationVocabulary): ReferentId[] => {
  const found: ReferentId[] = [];
  breadthFirst(relation, (it) => vocabulary.subs.get(it) ?? [], (it) => void found.push(it));
  return found;
};

/** Nearest first, without `relation` itself. */
const superRelations = (relation: ReferentId, vocabulary: RelationVocabulary): ReferentId[] => {
  const found: ReferentId[] = [];
  breadthFirst(relation, (it) => vocabulary.supers.get(it) ?? [], (it) => void found.push(it));
  return found.slice(1);
};

/** A referent that the sources do not hold may still exist. */
const isDeleted = (id: ReferentId, sources: RelationSources): boolean => sources.referent(id)?.deleted === true;

const endsOf = (link: LinkState, sources: RelationSources): { subject: ReferentId; object: ReferentId } | undefined => {
  if (link.deleted || link.target.kind !== "referent") return undefined;
  const subject = subjectOf(link, sources);
  const object = link.target.id;
  if (subject === undefined || subject === object) return undefined;
  if (isDeleted(subject, sources) || isDeleted(object, sources)) return undefined;
  return { subject, object };
};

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

/** The edges from the first to the second. */
const statedBetween = (stated: readonly StatedEdge[]): ((subject: ReferentId, object: ReferentId) => readonly StatedEdge[]) => {
  const bySubject = new Map<ReferentId, Map<ReferentId, StatedEdge[]>>();
  for (const edge of stated) {
    const byObject = bySubject.get(edge.subject) ?? new Map<ReferentId, StatedEdge[]>();
    bySubject.set(edge.subject, byObject);
    push(byObject, edge.object, edge);
  }
  return (subject, object) => bySubject.get(subject)?.get(object) ?? [];
};

/**
 * An inverse is left out when a stated edge already gives it, by its relation or a narrower one: Aさん -(父親)-> Bさん
 * already gives Aさん -(親)-> Bさん. One with no relation is left out when any stated edge links its ends the same way.
 * @example
 *   // Aさん -(父親)-> Bさん, by a link of kind relation; 父親 ⊂ 親, and 親 is the inverse of 子
 *   RelationGraph.edges(sources);
 *   // [{ subject: a, relation: father, object: b, derived: false }, { subject: b, relation: child, object: a, derived: true }]
 */
const edges = (sources: RelationSources, words: RelationVocabulary = vocabulary(sources.links)): RelationEdge[] => {
  const stated = statedEdges(sources);
  const between = statedBetween(stated);
  /** Without `relation`, whether any edge links the two. */
  const states = (subject: ReferentId, object: ReferentId, relation: ReferentId | undefined) =>
    between(subject, object).some((edge) =>
      relation === undefined || edge.relation === relation || superRelations(edge.relation, words).includes(relation));
  const derived = stated.flatMap((edge): RelationEdge[] => {
    const relation = inverse(edge.relation, words);
    if (states(edge.object, edge.subject, relation)) return [];
    return [{ kind: "derived", subject: edge.object, object: edge.subject, relation, stated: edge.relation, link: edge.link }];
  });
  return [...stated, ...derived];
};

/** A mention between two referents that a stated edge links, either way, is left out, as that edge says more. */
const mentions = (sources: RelationSources): RelationEdge[] => {
  const between = statedBetween(statedEdges(sources));
  const linked = (a: ReferentId, b: ReferentId) => between(a, b).length > 0 || between(b, a).length > 0;
  return sources.links.flatMap((link): RelationEdge[] => {
    if (link.kind !== LinkKind.refersTo || link.source.kind !== "text") return [];
    const ends = endsOf(link, sources);
    return ends && !linked(ends.subject, ends.object) ? [{ kind: "mention", ...ends, link: link.id }] : [];
  });
};

export type RelationSelection = {
  /** With their sub-relations. Every relation when left out. */
  relations?: readonly ReferentId[];
  /** `depth`: how many edges away to go. Every edge when left out. */
  around?: { referent: ReferentId; depth: number };
};

/**
 * A derived edge is drawn when its relation or the one it is derived from is selected, so that a family tree drawn over
 * 血縁 shows 子 derived from 父親 even if 子 is not a sub-relation of 血縁. A mention states no relation, so with relations
 * chosen it is kept only when it touches a referent that their edges draw.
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

const nodesOf = (edges: readonly RelationEdge[]): ReferentId[] => [...new Set(edges.flatMap((edge) => [edge.subject, edge.object]))];

/** The same for an edge of a graph made anew, also once its relation is another. */
const keyOf = (edge: RelationEdge): string => `${edge.kind}:${edge.link}`;

export const RelationGraph = {
  keyOf, subjectOf, vocabulary, inverse, subRelations, superRelations, edges, mentions, select, nodesOf,
};
