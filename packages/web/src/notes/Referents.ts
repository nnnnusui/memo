import type { DocumentParent, DocumentState } from "@/domain/document/Document";
import type { DocumentId, PieceId, ReferentId, SectionId, WorkspaceId } from "@/domain/id";
import { commentKind, type ReferentParent, type ReferentState } from "@/domain/referent/Referent";
import type { LinkState } from "@/domain/link/Link";
import type { SectionState } from "@/domain/section/Section";
import type { Target } from "@/shared/core/es/runtime/Command";
import { VisibleText, type VisibleChar } from "@/web/text/VisibleText";

import { describedBy, refersTo } from "./Annotate";

/**
 * What the lookups read: the displayed state of each stream a client knows. Lookups scan every stream, since the
 * prototype loads them all; read models replace them once only the parts in view are loaded.
 */
export type Views = {
  view: (target: Target) => unknown;
  ids: (kind: string) => string[];
  pieceText: (id: PieceId) => string | undefined;
};

/** How many characters of the details a summary shows. */
export const summaryLength = 80;

const all = (views: Views): ReferentState[] =>
  views.ids("referent")
    .map((id) => views.view({ kind: "referent", id }) as ReferentState | undefined)
    .filter((referent): referent is ReferentState => referent !== undefined && !referent.deleted);

const get = (views: Views, id: ReferentId): ReferentState | undefined => {
  const state = views.view({ kind: "referent", id }) as ReferentState | undefined;
  return state && !state.deleted ? state : undefined;
};

const links = (views: Views): LinkState[] =>
  views.ids("link")
    .map((id) => views.view({ kind: "link", id }) as LinkState | undefined)
    .filter((link): link is LinkState => link !== undefined && !link.deleted);

const chars = (views: Views, section: SectionId): VisibleChar[] => {
  const state = views.view({ kind: "section", id: section }) as SectionState | undefined;
  return state ? VisibleText.of(state.placement, views.pieceText) : [];
};

/** Where a section is: its document, and the workspace that document belongs to, through any referents in between. */
export type Place = { document: DocumentId; workspace: WorkspaceId };

/** How many parents `placeOf` follows before it gives up, so a malformed cycle cannot hang it. */
const maxDepth = 16;

/**
 * The place of `section`, such as the workspace of the document a comment's details belong to. `undefined` while a
 * stream on the way is not known yet.
 */
const placeOf = (views: Views, section: SectionId): Place | undefined => {
  const state = views.view({ kind: "section", id: section }) as SectionState | undefined;
  if (!state) return undefined;
  let parent: DocumentParent | ReferentParent | undefined = { kind: "document", id: state.document };
  for (let depth = 0; parent && depth < maxDepth; depth++) {
    if (parent.kind === "workspace") return { document: state.document, workspace: parent.id };
    const target: Target = parent;
    parent = (views.view(target) as DocumentState | ReferentState | undefined)?.parent;
  }
  return undefined;
};

const textOf = (list: readonly VisibleChar[]): string => list.map((char) => char.text).join("");

/**
 * The document of a referent's details: the target of its first `describedBy` link. `undefined` when it has none, such
 * as a referent created before details were documents, or while the document is not known yet.
 */
const details = (views: Views, id: ReferentId): DocumentState | undefined => {
  const link = links(views).find((it) =>
    it.kind === describedBy && it.source.kind === "referent" && it.source.id === id && it.target.kind === "document");
  if (!link || link.target.kind !== "document") return undefined;
  return views.view({ kind: "document", id: link.target.id }) as DocumentState | undefined;
};

/** The visible text of a referent's details, its sections joined by line breaks. */
const detailsText = (views: Views, id: ReferentId): string =>
  (details(views, id)?.sections ?? []).map((section) => textOf(chars(views, section))).join("\n");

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
 * The referents a span may refer to, other than comments: those whose label or an alias equals the span, ignoring case,
 * then those whose label or an alias contains it or is contained in it.
 */
const candidates = (all: readonly ReferentState[], span: string): ReferentState[] => {
  const text = normalize(span);
  if (text === "") return [];
  const names = (it: ReferentState) => [it.label, ...Object.values(it.aliases)].map(normalize).filter((n) => n !== "");
  const referents = all.filter((it) => it.kind !== commentKind);
  const exact = referents.filter((it) => names(it).includes(text));
  const partial = referents.filter((it) =>
    !exact.includes(it) && names(it).some((name) => name.includes(text) || text.includes(name)));
  return [...exact, ...partial];
};

/** A `refersTo` link to a referent, with the text of its span where both ends are visible. */
export type Mention = { link: LinkState; text: string | undefined };

/** The spans that refer to a referent, read in whichever section shows them. */
const mentions = (views: Views, id: ReferentId): Mention[] => {
  const sections = views.ids("section").map((section) => chars(views, section as SectionId));
  return links(views)
    .filter((link) => link.kind === refersTo && link.target.kind === "referent" && link.target.id === id)
    .map((link) => {
      if (link.source.kind !== "text") return { link, text: undefined };
      const { start, end } = link.source;
      for (const list of sections) {
        const from = VisibleText.indexOf(list, start);
        const to = VisibleText.indexOf(list, end);
        if (from !== -1 && to >= from) return { link, text: textOf(list.slice(from, to + 1)) };
      }
      return { link, text: undefined };
    });
};

/** A link between a referent and another one, other than to its details, from either end. */
export type Relation = { link: LinkState; other: ReferentId; outgoing: boolean };

const related = (views: Views, id: ReferentId): Relation[] =>
  links(views).flatMap((link): Relation[] => {
    if (link.source.kind !== "referent" || link.target.kind !== "referent") return [];
    if (link.source.id === id) return [{ link, other: link.target.id, outgoing: true }];
    if (link.target.id === id) return [{ link, other: link.source.id, outgoing: false }];
    return [];
  });

/** A link from a span of the visible text, by the indices of its first and last characters. */
export type TextMark = { link: LinkState; start: number; end: number; referent: ReferentId | undefined };

/** The links from spans of `list`, the visible characters of one section. */
const marks = (views: Views, list: readonly VisibleChar[]): TextMark[] =>
  links(views).flatMap((link) => {
    if (link.source.kind !== "text") return [];
    const start = VisibleText.indexOf(list, link.source.start);
    const end = VisibleText.indexOf(list, link.source.end);
    if (start === -1 && end === -1) return [];
    return [{ link, start, end, referent: link.target.kind === "referent" ? link.target.id : undefined }];
  });

/** Lookups of referents, their details and the text that mentions them, over the streams a client knows. */
export const Referents = {
  all, get, links, chars, placeOf, details, detailsText, summarize, candidates, mentions, related, marks,
};
