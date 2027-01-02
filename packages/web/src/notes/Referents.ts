import { Details, type DocumentId, type PieceId, type ReferentId, type TextChunkId, type WorkspaceId } from "@/core/domain/id";
import type { LinkState } from "@/core/domain/model/Link";
import { type ReferentParent, type ReferentState } from "@/core/domain/model/Referent";
import { Placement } from "@/core/domain/editing/Placement";
import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import type { Target } from "@/shared/core/es/runtime/Command";
import { VisibleText, type Range, type VisibleChar } from "@/web/text/VisibleText";

import type { RejectedEdit } from "@/web/text/EditStatus";
import { LinkKind, ReferentKind } from "@/core/domain/model/Vocabulary";

/** For the client's own annotation, while its link is not accepted. */
export type MarkStatus = { kind: "pending" } | { kind: "rejected"; rejection: RejectedEdit };

/**
 * A lookup reads only the IDs it is given, such as the answer of a watched query, so that it reads what the screen
 * retains and nothing else.
 */
export type Views = {
  view: (target: Target) => unknown;
  pieceText: (id: PieceId) => string | undefined;
};

export const summaryLength = 80;

const get = (views: Views, id: ReferentId): ReferentState | undefined => {
  const state = views.view({ kind: "referent", id }) as ReferentState | undefined;
  return state && !state.deleted ? state : undefined;
};

/** Those known and not deleted, in the order of `ids`. */
const referentsOf = (views: Views, ids: readonly string[]): ReferentState[] =>
  ids.map((id) => get(views, id as ReferentId)).filter((referent) => referent !== undefined);

/** Those known and not deleted, in the order of `ids`. */
const linksOf = (views: Views, ids: readonly string[]): LinkState[] =>
  ids.map((id) => views.view({ kind: "link", id }) as LinkState | undefined)
    .filter((link): link is LinkState => link !== undefined && !link.deleted);

/** Empty while the chunk is not known. */
const placementOf = (views: Views, chunk: TextChunkId): Placement =>
  (views.view({ kind: "textChunk", id: chunk }) as TextChunkState | undefined)?.placement ?? Placement.empty;

const chars = (views: Views, chunk: TextChunkId): VisibleChar[] => VisibleText.of(placementOf(views, chunk), views.pieceText);

/** The workspace is found through any referents in between. */
export type Place = { document: DocumentId; workspace: WorkspaceId };

/** A malformed cycle must not hang `placeOf`. */
const maxDepth = 16;

type Up = ReferentParent | { kind: "referent"; id: ReferentId };

/** The referent of a document is found by its ID, so the document need not be known. */
const upFrom = (views: Views, step: Up): Up | undefined => {
  if (step.kind === "workspace") return undefined;
  if (step.kind === "document") {
    const owner = Details.referentOf(step.id);
    return owner && { kind: "referent", id: owner };
  }
  return (views.view(step) as ReferentState | undefined)?.parent;
};

/** As far as they are known, `start` included when it is a referent. */
const chainFrom = (views: Views, start: Up): Target[] => {
  const chain: Target[] = [];
  for (let step: Up | undefined = start; step && step.kind !== "workspace" && chain.length < maxDepth; step = upFrom(views, step)) {
    if (step.kind === "referent") chain.push(step);
  }
  return chain;
};

/** `undefined` while a referent on the way is not known. */
const topOf = (views: Views, start: Up): WorkspaceId | undefined => {
  let step: Up | undefined = start;
  for (let depth = 0; step && depth < maxDepth; depth++) {
    if (step.kind === "workspace") return step.id;
    step = upFrom(views, step);
  }
  return undefined;
};

/** As far as they are known. Retaining them, until the chain stops growing, lets `placeOf` find the place. */
const placeChain = (views: Views, chunk: TextChunkId): Target[] => {
  const state = views.view({ kind: "textChunk", id: chunk }) as TextChunkState | undefined;
  return [{ kind: "textChunk", id: chunk }, ...(state ? chainFrom(views, { kind: "document", id: state.document }) : [])];
};

/** `undefined` while a stream on the way is not known. */
const placeOf = (views: Views, chunk: TextChunkId): Place | undefined => {
  const state = views.view({ kind: "textChunk", id: chunk }) as TextChunkState | undefined;
  if (!state) return undefined;
  const workspace = topOf(views, { kind: "document", id: state.document });
  return workspace && { document: state.document, workspace };
};

/** As far as they are known. Retaining them, until the chain stops growing, lets `workspaceOf` find the workspace. */
const referentChain = (views: Views, referent: ReferentId): Target[] => chainFrom(views, { kind: "referent", id: referent });

/** `undefined` while a stream on the way is not known. */
const workspaceOf = (views: Views, referent: ReferentId): WorkspaceId | undefined =>
  topOf(views, { kind: "referent", id: referent });

const textOf = (list: readonly VisibleChar[]): string => list.map((char) => char.text).join("");

const untitled: Readonly<Record<ReferentKind, string>> = {
  [ReferentKind.memo]: "無題のメモ",
  [ReferentKind.section]: "無題のセクション",
  [ReferentKind.comment]: "コメント",
  [ReferentKind.topic]: "無題のトピック",
};

/**
 * @example
 *   Referents.nameOf({ kind: "memo" }); // "無題のメモ"
 */
const nameOf = (referent: Pick<ReferentState, "kind" | "label" | "derivedName">): string =>
  referent.label ?? referent.derivedName ?? untitled[referent.kind];

/** `undefined` while the referent is not known, or once it is deleted. */
const nameOfId = (views: Views, id: ReferentId): string | undefined => {
  const referent = get(views, id);
  return referent && nameOf(referent);
};

const textOfChunks = (views: Views, chunks: readonly TextChunkId[]): string =>
  chunks.map((chunk) => textOf(chars(views, chunk))).join("\n");

/**
 * `length` is in code points.
 * @example
 *   Referents.summarize("Event Sourcing では…", 5); // "Event…"
 */
const summarize = (text: string, length = summaryLength): string => {
  const all = Array.from(text.trim());
  return all.length > length ? `${all.slice(0, length).join("")}…` : all.join("");
};

const normalize = (text: string): string => text.trim().toLowerCase();

/** Pages and parts of them, and comments, are not what a text is about. The domain allows a link to any. */
const notCandidates: readonly ReferentKind[] = [ReferentKind.comment, ReferentKind.memo, ReferentKind.section];

/** Those whose label or an alias equals `span`, ignoring case, then those that contain it or are contained in it. */
const candidates = (all: readonly ReferentState[], span: string, options: { kinds?: readonly ReferentKind[] } = {}): ReferentState[] => {
  const text = normalize(span);
  if (text === "") return [];
  const names = (it: ReferentState) => [it.label ?? "", ...Object.values(it.aliases)].map(normalize).filter((n) => n !== "");
  const { kinds } = options;
  const referents = all.filter((it) => (kinds ? kinds.includes(it.kind) : !notCandidates.includes(it.kind)));
  const exact = referents.filter((it) => names(it).includes(text));
  const partial = referents.filter((it) =>
    !exact.includes(it) && names(it).some((name) => name.includes(text) || text.includes(name)));
  return [...exact, ...partial];
};

export const searchLimit = 10;

/**
 * With nothing typed, the referents by label.
 * @example
 *   Referents.search(all, "");   // the first referents by label
 *   Referents.search(all, "ES"); // those whose label or alias matches, exact ones first
 */
const search = (all: readonly ReferentState[], text: string, limit = searchLimit): ReferentState[] => {
  const found = text.trim() === ""
    ? all.filter((it) => !notCandidates.includes(it.kind)).sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
    : candidates(all, text);
  return found.slice(0, limit);
};

const isMention = (link: LinkState): boolean => link.kind === LinkKind.refersTo && link.source.kind === "text";

/**
 * From the chunk that the mention was made in to where the span is now, as far as `views` holds them: reading the
 * chunks given leads to the next, if any.
 */
const mentionTrail = (views: Views, link: LinkState): readonly TextChunkId[] => {
  if (link.source.kind !== "text") return [];
  const known = (chunk: TextChunkId) => (views.view({ kind: "textChunk", id: chunk }) as TextChunkState | undefined)?.placement;
  return Placement.trail(link.source.chunk, link.source.start, known).chunks;
};

/** What is left of the span, in whichever of `chunks` shows it. `undefined` when none does. */
const mentionText = (views: Views, link: LinkState, chunks: readonly TextChunkId[]): string | undefined => {
  if (link.source.kind !== "text") return undefined;
  for (const chunk of chunks) {
    const list = chars(views, chunk);
    const range = VisibleText.rangeIn(placementOf(views, chunk), list)(link.source);
    if (range) return textOf(list.slice(range.start, range.end + 1));
  }
  return undefined;
};

/** From either end, and never to the referent's own details. */
export type Relation = { link: LinkState; other: ReferentId; outgoing: boolean };

const related = (id: ReferentId, links: readonly LinkState[]): Relation[] =>
  links.flatMap((link): Relation[] => {
    if (link.source.kind !== "referent" || link.target.kind !== "referent") return [];
    if (link.source.id === id) return [{ link, other: link.target.id, outgoing: true }];
    if (link.target.id === id) return [{ link, other: link.source.id, outgoing: false }];
    return [];
  });

/** Of an annotation, between two times of its text. */
export type AnnotationChange = "added" | "changed" | "removed";

/** `start` and `end` are those of what is left of the annotated text. */
export type TextMark = Range & {
  link: LinkState;
  referent: ReferentId | undefined;
  status?: MarkStatus | undefined;
  change?: AnnotationChange | undefined;
  /** Whether an interim change made, changed or removed it. */
  interim?: boolean;
};

/** Of those of `links` of which anything shows in `list`, the characters of `placement`. */
const marks = (
  links: readonly LinkState[],
  placement: Placement,
  list: readonly VisibleChar[],
  statusOf: (link: LinkState) => MarkStatus | undefined = () => undefined,
): TextMark[] => {
  const rangeOf = VisibleText.rangeIn(placement, list);
  return links.flatMap((link) => {
    if (link.source.kind !== "text") return [];
    const range = rangeOf(link.source);
    if (!range) return [];
    const referent = link.target.kind === "referent" ? link.target.id : undefined;
    return [{ link, ...range, referent, status: statusOf(link) }];
  });
};

export const Referents = {
  get, referentsOf, linksOf, placementOf, chars, placeChain, placeOf, referentChain, workspaceOf, nameOf, nameOfId, textOfChunks, summarize, candidates, search,
  isMention, mentionTrail, mentionText, related, marks,
};
