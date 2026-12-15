import type { DocumentState } from "@/domain/document/Document";
import type { EntityState } from "@/domain/entity/Entity";
import type { EntityId, PieceId, SectionId } from "@/domain/id";
import type { LinkState } from "@/domain/link/Link";
import type { SectionState } from "@/domain/section/Section";
import type { Target } from "@/shared/core/es/runtime/Command";
import { VisibleText, type VisibleChar } from "@/web/text/VisibleText";

import { describedBy, memoKind, refersTo } from "./Annotate";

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

const entities = (views: Views): EntityState[] =>
  views.ids("entity")
    .map((id) => views.view({ kind: "entity", id }) as EntityState | undefined)
    .filter((entity): entity is EntityState => entity !== undefined && !entity.deleted);

const entity = (views: Views, id: EntityId): EntityState | undefined => {
  const state = views.view({ kind: "entity", id }) as EntityState | undefined;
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

const textOf = (list: readonly VisibleChar[]): string => list.map((char) => char.text).join("");

/**
 * The document of an entity's details: the target of its first `describedBy` link. `undefined` when it has none, such
 * as an entity created before details were documents, or while the document is not known yet.
 */
const details = (views: Views, id: EntityId): DocumentState | undefined => {
  const link = links(views).find((it) =>
    it.kind === describedBy && it.source.kind === "entity" && it.source.id === id && it.target.kind === "document");
  if (!link || link.target.kind !== "document") return undefined;
  return views.view({ kind: "document", id: link.target.id }) as DocumentState | undefined;
};

/** The visible text of an entity's details, its sections joined by line breaks. */
const detailsText = (views: Views, id: EntityId): string =>
  (details(views, id)?.sections ?? []).map((section) => textOf(chars(views, section))).join("\n");

/**
 * The first `length` characters (code points) of `text`, with an ellipsis when it is cut.
 * @example
 *   Concepts.summarize("Event Sourcing では…", 5); // "Event…"
 */
const summarize = (text: string, length = summaryLength): string => {
  const all = Array.from(text.trim());
  return all.length > length ? `${all.slice(0, length).join("")}…` : all.join("");
};

const normalize = (text: string): string => text.trim().toLowerCase();

/**
 * The entities a span may refer to, other than memos: those whose label or an alias equals the span, ignoring case,
 * then those whose label or an alias contains it or is contained in it.
 */
const candidates = (all: readonly EntityState[], span: string): EntityState[] => {
  const text = normalize(span);
  if (text === "") return [];
  const names = (it: EntityState) => [it.label, ...Object.values(it.aliases)].map(normalize).filter((n) => n !== "");
  const concepts = all.filter((it) => it.kind !== memoKind);
  const exact = concepts.filter((it) => names(it).includes(text));
  const partial = concepts.filter((it) =>
    !exact.includes(it) && names(it).some((name) => name.includes(text) || text.includes(name)));
  return [...exact, ...partial];
};

/** A `refersTo` link to an entity, with the text of its span where both ends are visible. */
export type Mention = { link: LinkState; text: string | undefined };

/** The spans that refer to an entity, read in whichever section shows them. */
const mentions = (views: Views, id: EntityId): Mention[] => {
  const sections = views.ids("section").map((section) => chars(views, section as SectionId));
  return links(views)
    .filter((link) => link.kind === refersTo && link.target.kind === "entity" && link.target.id === id)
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

/** A link between an entity and another one, other than to its details, from either end. */
export type Relation = { link: LinkState; other: EntityId; outgoing: boolean };

const related = (views: Views, id: EntityId): Relation[] =>
  links(views).flatMap((link): Relation[] => {
    if (link.source.kind !== "entity" || link.target.kind !== "entity") return [];
    if (link.source.id === id) return [{ link, other: link.target.id, outgoing: true }];
    if (link.target.id === id) return [{ link, other: link.source.id, outgoing: false }];
    return [];
  });

/** A link from a span of the visible text, by the indices of its first and last characters. */
export type TextMark = { link: LinkState; start: number; end: number; entity: EntityId | undefined };

/** The links from spans of `list`, the visible characters of one section. */
const marks = (views: Views, list: readonly VisibleChar[]): TextMark[] =>
  links(views).flatMap((link) => {
    if (link.source.kind !== "text") return [];
    const start = VisibleText.indexOf(list, link.source.start);
    const end = VisibleText.indexOf(list, link.source.end);
    if (start === -1 && end === -1) return [];
    return [{ link, start, end, entity: link.target.kind === "entity" ? link.target.id : undefined }];
  });

/** Lookups of concepts, their details and the text that mentions them, over the streams a client knows. */
export const Concepts = {
  entities, entity, links, chars, details, detailsText, summarize, candidates, mentions, related, marks,
};
