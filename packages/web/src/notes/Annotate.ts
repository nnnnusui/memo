import { AliasId, DocumentId, EntityId, LinkId, PieceId, SectionId } from "@/domain/id";
import type { CharRef } from "@/domain/text/Piece";
import type { Target } from "@/shared/core/es/runtime/Command";

/** One command of a flow, sent to `target` in the order of the flow. */
export type Step = { target: Target; kind: string; payload: unknown };

/** A selected span of visible text: its first and last characters, both inclusive, and its text. */
export type SelectedSpan = { start: CharRef; end: CharRef; text: string };

/** The kind of a link from an entity to the document of its details. */
export const describedBy = "describedBy";
/** The kind of a link from a span of text to the entity it is about. */
export const refersTo = "refersTo";
/** The kind of an entity that holds a memo in its details. */
export const memoKind = "memo";

/**
 * Creates an entity with its details: the entity, a document titled with its label, the document's first section, and
 * the `describedBy` link to the document. The details are created with the entity, by the one client that creates it,
 * so no two clients race to create them.
 */
const entityWithDetails = (kind: string, label: string) => {
  const entity = EntityId.generate();
  const document = DocumentId.generate();
  const section = SectionId.generate();
  const link = LinkId.generate();
  const steps: Step[] = [
    { target: { kind: "entity", id: entity }, kind: "create", payload: { id: entity, kind, label } },
    { target: { kind: "document", id: document }, kind: "create", payload: { id: document, title: label } },
    { target: { kind: "section", id: section }, kind: "create", payload: { id: section, document } },
    { target: { kind: "document", id: document }, kind: "addSection", payload: { section, after: null } },
    {
      target: { kind: "link", id: link },
      kind: "create",
      payload: { id: link, kind: describedBy, source: { kind: "entity", id: entity }, target: { kind: "document", id: document } },
    },
  ];
  return { entity, section, steps };
};

/** The `refersTo` link from `span` to `entity`, naming `alias` when the span reads as one. */
const mention = (span: SelectedSpan, entity: EntityId, alias?: AliasId): Step => {
  const id = LinkId.generate();
  const target = alias ? { kind: "entity", id: entity, alias } : { kind: "entity", id: entity };
  return {
    target: { kind: "link", id },
    kind: "create",
    payload: { id, kind: refersTo, source: { kind: "text", start: span.start, end: span.end }, target },
  };
};

/**
 * Links `span` to an existing entity. `alias` names the alias the span reads as: an existing one by its ID, or
 * `{ add: text }` to add the span as a new alias first.
 * @example
 *   // 「ES」 linked to the term "Event Sourcing", adding 「ES」 as its alias
 *   Annotate.toExisting(span, term, { add: "ES" });
 */
const toExisting = (span: SelectedSpan, entity: EntityId, alias?: AliasId | { add: string }): Step[] => {
  if (alias === undefined) return [mention(span, entity)];
  if (typeof alias === "string") return [mention(span, entity, alias)];
  const id = AliasId.generate();
  return [
    { target: { kind: "entity", id: entity }, kind: "addAlias", payload: { alias: id, text: alias.add } },
    mention(span, entity, id),
  ];
};

/** Registers the span as a new concept, labeled with its text, and links the span to it. */
const toNewConcept = (span: SelectedSpan, kind = "term"): Step[] => {
  const created = entityWithDetails(kind, span.text);
  return [...created.steps, mention(span, created.entity)];
};

/** Adds a memo on `span`: an entity of kind `memo` labeled with the span, with `text` written into its details. */
const memo = (span: SelectedSpan, text: string): Step[] => {
  const created = entityWithDetails(memoKind, span.text);
  const write: Step = {
    target: { kind: "section", id: created.section },
    kind: "writeText",
    payload: { piece: { id: PieceId.generate(), text }, after: null },
  };
  return [...created.steps, ...(text === "" ? [] : [write]), mention(span, created.entity)];
};

/** The commands of each way to annotate a span, in the order they are sent. */
export const Annotate = { toExisting, toNewConcept, memo, entityWithDetails };
