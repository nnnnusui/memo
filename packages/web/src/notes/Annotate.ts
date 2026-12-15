import { AliasId, DocumentId, LinkId, PieceId, ReferentId, SectionId, type WorkspaceId } from "@/domain/id";
import type { ReferentParent } from "@/domain/referent/Referent";
import type { CharRef } from "@/domain/text/Piece";
import type { Target } from "@/shared/core/es/runtime/Command";

/** One command of a flow, sent to `target` in the order of the flow. */
export type Step = { target: Target; kind: string; payload: unknown };

/**
 * A selected span of visible text: the section it was selected in, its first and last characters, both inclusive,
 * and its text.
 */
export type SelectedSpan = { section: SectionId; start: CharRef; end: CharRef; text: string };

/** The kind of a link from a referent to the document of its details. */
export const describedBy = "describedBy";
/** The kind of a link from a span of text to the referent it is about. */
export const refersTo = "refersTo";
/** The kind of a referent that a span is about, such as a term or a subject, registered from the annotate panel. */
export const topicKind = "topic";
/** The kind of a referent that holds a comment in its details. */
export const commentKind = "comment";

/**
 * Creates a referent with its details: the referent, a document titled with its label, the document's first section, and
 * the `describedBy` link to the document. The details are created with the referent, by the one client that creates it,
 * so no two clients race to create them. The details document belongs to the referent, so whoever may change the
 * referent's own comment may write its details.
 */
const referentWithDetails = (kind: string, label: string, parent: ReferentParent) => {
  const referent = ReferentId.generate();
  const document = DocumentId.generate();
  const section = SectionId.generate();
  const link = LinkId.generate();
  const steps: Step[] = [
    { target: { kind: "referent", id: referent }, kind: "create", payload: { id: referent, kind, label, parent } },
    {
      target: { kind: "document", id: document },
      kind: "create",
      payload: { id: document, title: label, parent: { kind: "referent", id: referent } },
    },
    { target: { kind: "section", id: section }, kind: "create", payload: { id: section, document } },
    { target: { kind: "document", id: document }, kind: "addSection", payload: { section, after: null } },
    {
      target: { kind: "link", id: link },
      kind: "create",
      payload: { id: link, kind: describedBy, source: { kind: "referent", id: referent }, target: { kind: "document", id: document } },
    },
  ];
  return { referent, section, steps };
};

/** The `refersTo` link from `span` to `referent`, naming `alias` when the span reads as one. */
const mention = (span: SelectedSpan, referent: ReferentId, alias?: AliasId): Step => {
  const id = LinkId.generate();
  const target = alias ? { kind: "referent", id: referent, alias } : { kind: "referent", id: referent };
  return {
    target: { kind: "link", id },
    kind: "create",
    payload: { id, kind: refersTo, source: { kind: "text", section: span.section, start: span.start, end: span.end }, target },
  };
};

/**
 * Links `span` to an existing referent. `alias` names the alias the span reads as: an existing one by its ID, or
 * `{ add: text }` to add the span as a new alias first.
 * @example
 *   // 「ES」 linked to the topic "Event Sourcing", adding 「ES」 as its alias
 *   Annotate.toExisting(span, topic, { add: "ES" });
 */
const toExisting = (span: SelectedSpan, referent: ReferentId, alias?: AliasId | { add: string }): Step[] => {
  if (alias === undefined) return [mention(span, referent)];
  if (typeof alias === "string") return [mention(span, referent, alias)];
  const id = AliasId.generate();
  return [
    { target: { kind: "referent", id: referent }, kind: "addAlias", payload: { alias: id, text: alias.add } },
    mention(span, referent, id),
  ];
};

/** Registers the span as a new topic of `workspace`, labeled with its text, and links the span to it. */
const toNewTopic = (span: SelectedSpan, workspace: WorkspaceId, kind = topicKind): Step[] => {
  const created = referentWithDetails(kind, span.text, { kind: "workspace", id: workspace });
  return [...created.steps, mention(span, created.referent)];
};

/**
 * Adds a comment on `span`: a referent of kind `comment` labeled with the span, with `text` written into its details.
 * It belongs to `document`, the document of the span, so a commenter on that document may add it.
 */
const comment = (span: SelectedSpan, document: DocumentId, text: string): Step[] => {
  const created = referentWithDetails(commentKind, span.text, { kind: "document", id: document });
  const write: Step = {
    target: { kind: "section", id: created.section },
    kind: "writeText",
    payload: { piece: { id: PieceId.generate(), text }, after: null },
  };
  return [...created.steps, ...(text === "" ? [] : [write]), mention(span, created.referent)];
};

/** The commands of each way to annotate a span, in the order they are sent. */
export const Annotate = { toExisting, toNewTopic, comment, referentWithDetails };
