import { Details, type DocumentId, type PieceId, type ReferentId, type TextChunkId, type WorkspaceId } from "@/core/domain/id";
import type { LinkState } from "@/core/domain/model/Link";
import { type ReferentParent, type ReferentState } from "@/core/domain/model/Referent";
import { Placement } from "@/core/domain/editing/Placement";
import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import type { Target } from "@/shared/core/es/runtime/Command";
import { VisibleText, type VisibleChar } from "@/web/text/VisibleText";

import type { RejectedEdit } from "@/web/text/EditStatus";
import { LinkKind, ReferentKind } from "@/core/domain/model/Vocabulary";

/** The status of the client's own annotation: its link sent and not yet accepted, or rejected as `rejection`. */
export type MarkStatus = { kind: "pending" } | { kind: "rejected"; rejection: RejectedEdit };

/**
 * What the lookups read: the displayed state of the streams a client holds. A lookup reads only the IDs it is given,
 * such as the answer of a watched query, so it reads what the screen retains and nothing else.
 */
export type Views = {
  view: (target: Target) => unknown;
  pieceText: (id: PieceId) => string | undefined;
};

/** How many characters of the details a summary shows. */
export const summaryLength = 80;

const get = (views: Views, id: ReferentId): ReferentState | undefined => {
  const state = views.view({ kind: "referent", id }) as ReferentState | undefined;
  return state && !state.deleted ? state : undefined;
};

/** The referents of `ids` that are known and not deleted, in the order of `ids`. */
const referentsOf = (views: Views, ids: readonly string[]): ReferentState[] =>
  ids.map((id) => get(views, id as ReferentId)).filter((referent) => referent !== undefined);

/** The links of `ids` that are known and not deleted, in the order of `ids`. */
const linksOf = (views: Views, ids: readonly string[]): LinkState[] =>
  ids.map((id) => views.view({ kind: "link", id }) as LinkState | undefined)
    .filter((link): link is LinkState => link !== undefined && !link.deleted);

const chars = (views: Views, chunk: TextChunkId): VisibleChar[] => {
  const state = views.view({ kind: "textChunk", id: chunk }) as TextChunkState | undefined;
  return state ? VisibleText.of(state.placement, views.pieceText) : [];
};

/**
 * Where a text chunk is: its document, and the workspace that document belongs to, through any referents in between.
 */
export type Place = { document: DocumentId; workspace: WorkspaceId };

/** How many parents `placeOf` follows before it gives up, so a malformed cycle cannot hang it. */
const maxDepth = 16;

/** A step up the tree of places: a document, a referent, or the workspace at the top. */
type Up = ReferentParent | { kind: "referent"; id: ReferentId };

/**
 * The parent of `step`: for a document, the referent whose details it holds, by its ID, so the document need not be
 * known; for a referent, the parent it names, once it is known.
 */
const upFrom = (views: Views, step: Up): Up | undefined => {
  if (step.kind === "workspace") return undefined;
  if (step.kind === "document") {
    const owner = Details.referentOf(step.id);
    return owner && { kind: "referent", id: owner };
  }
  return (views.view(step) as ReferentState | undefined)?.parent;
};

/**
 * The referents from `start` up to its workspace, as far as they are known, `start` included when it is one. Retaining
 * them, until the chain stops growing, lets `placeOf` and `workspaceOf` find the place.
 */
const chainFrom = (views: Views, start: Up): Target[] => {
  const chain: Target[] = [];
  for (let step: Up | undefined = start; step && step.kind !== "workspace" && chain.length < maxDepth; step = upFrom(views, step)) {
    if (step.kind === "referent") chain.push(step);
  }
  return chain;
};

/** The workspace at the top of `start`, or `undefined` while a referent on the way is not known. */
const topOf = (views: Views, start: Up): WorkspaceId | undefined => {
  let step: Up | undefined = start;
  for (let depth = 0; step && depth < maxDepth; depth++) {
    if (step.kind === "workspace") return step.id;
    step = upFrom(views, step);
  }
  return undefined;
};

/**
 * The streams from `chunk` up to its workspace, as far as they are known: the text chunk and the referents above it.
 * Retaining them, until the chain stops growing, lets `placeOf` find the place.
 */
const placeChain = (views: Views, chunk: TextChunkId): Target[] => {
  const state = views.view({ kind: "textChunk", id: chunk }) as TextChunkState | undefined;
  return [{ kind: "textChunk", id: chunk }, ...(state ? chainFrom(views, { kind: "document", id: state.document }) : [])];
};

/**
 * The place of `chunk`, such as the workspace of the document a comment's details belong to. `undefined` while a
 * stream on the way is not known yet.
 */
const placeOf = (views: Views, chunk: TextChunkId): Place | undefined => {
  const state = views.view({ kind: "textChunk", id: chunk }) as TextChunkState | undefined;
  if (!state) return undefined;
  const workspace = topOf(views, { kind: "document", id: state.document });
  return workspace && { document: state.document, workspace };
};

/**
 * The streams from `referent` up to its workspace, as far as they are known: the referent, and each parent after it,
 * such as the document a comment annotates. Retaining them, until the chain stops growing, lets `workspaceOf` find it.
 */
const referentChain = (views: Views, referent: ReferentId): Target[] => chainFrom(views, { kind: "referent", id: referent });

/**
 * The workspace `referent` is in, through the document of a comment. `undefined` while a stream on the way is not
 * known.
 */
const workspaceOf = (views: Views, referent: ReferentId): WorkspaceId | undefined =>
  topOf(views, { kind: "referent", id: referent });

const textOf = (list: readonly VisibleChar[]): string => list.map((char) => char.text).join("");

/** What a referent without a label is called, by its kind, such as 無題のメモ. */
const untitled: Readonly<Record<ReferentKind, string>> = {
  [ReferentKind.memo]: "無題のメモ",
  [ReferentKind.section]: "無題のセクション",
  [ReferentKind.comment]: "コメント",
  [ReferentKind.topic]: "無題のトピック",
};

/**
 * The name a referent is shown by: its label, else the name derived from its body, else what its kind is called.
 * @example
 *   Referents.nameOf({ kind: "memo" }); // "無題のメモ"
 */
const nameOf = (referent: Pick<ReferentState, "kind" | "label" | "derivedName">): string =>
  referent.label ?? referent.derivedName ?? untitled[referent.kind];

/** The name of the referent `id`, as `nameOf` gives it, or `undefined` while it is not known or once it is deleted. */
const nameOfId = (views: Views, id: ReferentId): string | undefined => {
  const referent = get(views, id);
  return referent && nameOf(referent);
};

/** The visible text of `chunks`, joined by line breaks, such as the text chunks of a referent's details. */
const textOfChunks = (views: Views, chunks: readonly TextChunkId[]): string =>
  chunks.map((chunk) => textOf(chars(views, chunk))).join("\n");

/**
 * The first `length` characters (code points) of `text`, with an ellipsis when it is cut.
 * @example
 *   Referents.summarize("Event Sourcing では…", 5); // "Event…"
 */
const summarize = (text: string, length = summaryLength): string => {
  const all = Array.from(text.trim());
  return all.length > length ? `${all.slice(0, length).join("")}…` : all.join("");
};

const normalize = (text: string): string => text.trim().toLowerCase();

/**
 * The kinds of referent a span is not linked to by default, as what it is about: comments, and memos and sections,
 * which are pages and parts of them rather than what a text is about. `candidates` takes other `kinds` in place of this
 * list; the domain allows a link to any. A relation is a topic, so a span may be about it too.
 */
const notCandidates: readonly ReferentKind[] = [ReferentKind.comment, ReferentKind.memo, ReferentKind.section];

/**
 * The referents a span may refer to, of `kinds` or else other than those of `notCandidates`: those whose label or an
 * alias equals the span, ignoring case, then those whose label or an alias contains it or is contained in it.
 */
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

/** How many referents a search shows at most. */
export const searchLimit = 10;

/**
 * The referents a search for `text` shows: the candidates for it, or with nothing typed, every referent other than
 * comments and memos by label; at most `limit`.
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

/** Whether `link` is a mention: a `refersTo` link from text. */
const isMention = (link: LinkState): boolean => link.kind === LinkKind.refersTo && link.source.kind === "text";

/**
 * The text chunks that a mention's span was moved through, from the one it was made in to where it is now, as far as
 * `views` holds them: reading the chunks given leads to the next, if any.
 */
const mentionTrail = (views: Views, link: LinkState): readonly TextChunkId[] => {
  if (link.source.kind !== "text") return [];
  const placementOf = (chunk: TextChunkId) => (views.view({ kind: "textChunk", id: chunk }) as TextChunkState | undefined)?.placement;
  return Placement.trail(link.source.chunk, link.source.start, placementOf).chunks;
};

/**
 * The text of a mention's span, read in whichever of `chunks` shows both its ends, such as those of its trail. `undefined` when none of them shows it.
 */
const mentionText = (views: Views, link: LinkState, chunks: readonly TextChunkId[]): string | undefined => {
  if (link.source.kind !== "text") return undefined;
  const { start, end } = link.source;
  for (const chunk of chunks) {
    const list = chars(views, chunk);
    const from = VisibleText.indexOf(list, start);
    const to = VisibleText.indexOf(list, end);
    if (from !== -1 && to >= from) return textOf(list.slice(from, to + 1));
  }
  return undefined;
};

/** A link between a referent and another one, other than to its details, from either end. */
export type Relation = { link: LinkState; other: ReferentId; outgoing: boolean };

/** The relations of `id` among `links`, such as the links from it and to it. */
const related = (id: ReferentId, links: readonly LinkState[]): Relation[] =>
  links.flatMap((link): Relation[] => {
    if (link.source.kind !== "referent" || link.target.kind !== "referent") return [];
    if (link.source.id === id) return [{ link, other: link.target.id, outgoing: true }];
    if (link.target.id === id) return [{ link, other: link.source.id, outgoing: false }];
    return [];
  });

/**
 * A link from a span of the visible text, by the indices of its first and last characters, with the status of the
 * client's own link that the server has not accepted.
 */
export type TextMark = {
  link: LinkState;
  start: number;
  end: number;
  referent: ReferentId | undefined;
  status?: MarkStatus | undefined;
};

/** The links among `links` from spans of `list`, the visible characters of one text chunk, each with its status. */
const marks = (
  links: readonly LinkState[],
  list: readonly VisibleChar[],
  statusOf: (link: LinkState) => MarkStatus | undefined = () => undefined,
): TextMark[] =>
  links.flatMap((link) => {
    if (link.source.kind !== "text") return [];
    const start = VisibleText.indexOf(list, link.source.start);
    const end = VisibleText.indexOf(list, link.source.end);
    if (start === -1 && end === -1) return [];
    const referent = link.target.kind === "referent" ? link.target.id : undefined;
    return [{ link, start, end, referent, status: statusOf(link) }];
  });

/** */
export const Referents = {
  get, referentsOf, linksOf, chars, placeChain, placeOf, referentChain, workspaceOf, nameOf, nameOfId, textOfChunks, summarize, candidates, search,
  isMention, mentionTrail, mentionText, related, marks,
};
