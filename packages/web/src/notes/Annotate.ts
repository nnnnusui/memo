import { AliasId, DocumentId, LinkId, PieceId, ReferentId, SectionId, type WorkspaceId } from "@/core/domain/id";
import { describedBy, inverseOf, refersTo, relation as relationLink, subRelationOf } from "@/core/domain/link/LinkKind";
import { commentKind, relationKind, topicKind, type ReferentParent } from "@/core/domain/referent/Referent";
import type { CharRef } from "@/core/domain/text/Piece";
import type { Target } from "@/shared/core/es/runtime/Command";

/** One command of a flow, sent to `target` in the order of the flow. */
export type Step = { target: Target; kind: string; payload: unknown };

/**
 * A selected span of visible text: the section it was selected in, its first and last characters, both inclusive,
 * and its text.
 */
export type SelectedSpan = { section: SectionId; start: CharRef; end: CharRef; text: string };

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

/**
 * The `refersTo` link from `span` to `referent`, naming `alias` when the span reads as one, and stating `relation` from
 * the referent whose details hold the span when it is given.
 */
const mention = (span: SelectedSpan, referent: ReferentId, alias?: AliasId, relation?: ReferentId): Step => {
  const id = LinkId.generate();
  const target = alias ? { kind: "referent", id: referent, alias } : { kind: "referent", id: referent };
  const source = { kind: "text", section: span.section, start: span.start, end: span.end };
  return {
    target: { kind: "link", id },
    kind: "create",
    payload: { id, kind: refersTo, source, target, ...(relation ? { relation } : {}) },
  };
};

/**
 * Links `span` to an existing referent. `alias` names the alias the span reads as: an existing one by its ID, or
 * `{ add: text }` to add the span as a new alias first. `relation` is the relation the link states.
 * @example
 *   // 「ES」 linked to the topic "Event Sourcing", adding 「ES」 as its alias
 *   Annotate.toExisting(span, topic, { add: "ES" });
 *   // 「B」 in the details of Aさん linked to Bさん, stating that Bさん is the father of Aさん
 *   Annotate.toExisting(span, b, undefined, father);
 */
const toExisting = (
  span: SelectedSpan,
  referent: ReferentId,
  alias?: AliasId | { add: string },
  relation?: ReferentId,
): Step[] => {
  if (alias === undefined || typeof alias === "string") return [mention(span, referent, alias, relation)];
  const id = AliasId.generate();
  return [
    { target: { kind: "referent", id: referent }, kind: "addAlias", payload: { alias: id, text: alias.add } },
    mention(span, referent, id, relation),
  ];
};

/**
 * Registers the span as a new topic of `workspace`, labeled with its text, and links the span to it, stating
 * `relation` when it is given.
 */
const toNewTopic = (span: SelectedSpan, workspace: WorkspaceId, relation?: ReferentId): Step[] => {
  const created = referentWithDetails(topicKind, span.text, { kind: "workspace", id: workspace });
  return [...created.steps, mention(span, created.referent, undefined, relation)];
};

/** Creates a relation of `workspace` labeled `label`, such as 父親, with its details. */
const newRelation = (label: string, workspace: WorkspaceId) => {
  const { referent, steps } = referentWithDetails(relationKind, label, { kind: "workspace", id: workspace });
  return { relation: referent, steps };
};

/** A link of a system kind between two referents, such as the inverse of a relation, labeled with `relation` if given. */
const between = (kind: string, from: ReferentId, to: ReferentId, relation?: ReferentId): Step => {
  const id = LinkId.generate();
  const ends = { source: { kind: "referent", id: from }, target: { kind: "referent", id: to } };
  return { target: { kind: "link", id }, kind: "create", payload: { id, kind, ...ends, ...(relation ? { relation } : {}) } };
};

/**
 * States `relation` from `subject` to `object` with a link between the two, for a relation no text states, or whose
 * subject is not the referent whose details state it.
 * @example
 *   Annotate.relate(ichiro, spouse, hanako); // 一郎 -(配偶者)-> 花子
 */
const relate = (subject: ReferentId, relation: ReferentId, object: ReferentId): Step =>
  between(relationLink, subject, object, relation);

/** Makes `inverse` the inverse of `relation`, both ways: `relation` itself for a symmetric one, such as 兄弟. */
const defineInverse = (relation: ReferentId, inverse: ReferentId): Step => between(inverseOf, relation, inverse);

/** Makes `relation` a sub-relation of `broader`, such as 父親 of 親. */
const defineBroader = (relation: ReferentId, broader: ReferentId): Step => between(subRelationOf, relation, broader);

/** Sets the relation `link` states, or clears it when `relation` is left out. */
const relabel = (link: LinkId, relation?: ReferentId): Step =>
  ({ target: { kind: "link", id: link }, kind: "relabel", payload: relation ? { relation } : {} });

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

/** The commands of each way to annotate a span, and to define relations, in the order they are sent. */
export const Annotate = {
  toExisting, toNewTopic, comment, referentWithDetails, newRelation, relate, defineInverse, defineBroader, relabel,
};
