import { AliasId, DocumentId, LinkId, PieceId, ReferentId, SectionId, type WorkspaceId } from "@/core/domain/id";
import { describedBy, inverseOf, refersTo, relation as relationLink, subRelationOf } from "@/core/domain/link/LinkKind";
import { commentKind, memoKind, topicKind, type ReferentParent } from "@/core/domain/referent/Referent";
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
  return { referent, document, section, steps };
};

/** The `refersTo` link from `span` to `referent`, naming `alias` when the span reads as one. */
const mention = (span: SelectedSpan, referent: ReferentId, alias?: AliasId): Step => {
  const id = LinkId.generate();
  const target = alias ? { kind: "referent", id: referent, alias } : { kind: "referent", id: referent };
  const source = { kind: "text", section: span.section, start: span.start, end: span.end };
  return { target: { kind: "link", id }, kind: "create", payload: { id, kind: refersTo, source, target } };
};

/**
 * A relation an annotation also states, from `subject`, the referent whose details hold the span, to the referent the
 * span is linked to. It is stated by a link between the two, not by the mention, so the relations of a pair stay in
 * one place however many spans mention one from the other.
 */
export type Relating = { subject: ReferentId; relation: ReferentId };

/**
 * Links `span` to an existing referent. `alias` names the alias the span reads as: an existing one by its ID, or
 * `{ add: text }` to add the span as a new alias first. `relating` also states a relation to the referent.
 * @example
 *   // 「ES」 linked to the topic "Event Sourcing", adding 「ES」 as its alias
 *   Annotate.toExisting(span, topic, { add: "ES" });
 *   // 「B」 in the details of Aさん linked to Bさん, also stating that Bさん is the father of Aさん
 *   Annotate.toExisting(span, b, undefined, { subject: a, relation: father });
 */
const toExisting = (
  span: SelectedSpan,
  referent: ReferentId,
  alias?: AliasId | { add: string },
  relating?: Relating,
): Step[] => {
  const related = relating ? [relate(relating.subject, relating.relation, referent)] : [];
  if (alias === undefined || typeof alias === "string") return [mention(span, referent, alias), ...related];
  const id = AliasId.generate();
  return [
    { target: { kind: "referent", id: referent }, kind: "addAlias", payload: { alias: id, text: alias.add } },
    mention(span, referent, id),
    ...related,
  ];
};

/**
 * Registers the span as a new topic of `workspace`, labeled with its text, and links the span to it, also stating
 * the relation of `relating` to it when it is given.
 */
const toNewTopic = (span: SelectedSpan, workspace: WorkspaceId, relating?: Relating): Step[] => {
  const created = referentWithDetails(topicKind, span.text, { kind: "workspace", id: workspace });
  const related = relating ? [relate(relating.subject, relating.relation, created.referent)] : [];
  return [...created.steps, mention(span, created.referent), ...related];
};

/** Creates a relation of `workspace` labeled `label`, such as 父親: a topic with its details, marked as a relation. */
const newRelation = (label: string, workspace: WorkspaceId) => {
  const { referent, steps } = referentWithDetails(topicKind, label, { kind: "workspace", id: workspace });
  return { relation: referent, steps: [...steps, markAsRelation(referent)] };
};

/**
 * Creates a memo of `workspace` titled `title`: a referent of kind `memo` with its details, which are its text, and
 * `text` written into them when it is not empty.
 * @example
 *   const { memo, section, steps } = Annotate.newMemo("買い物", workspace, "牛乳と卵");
 */
const newMemo = (title: string, workspace: WorkspaceId, text = "") => {
  const { referent, document, section, steps } = referentWithDetails(memoKind, title, { kind: "workspace", id: workspace });
  const write: Step = {
    target: { kind: "section", id: section },
    kind: "writeText",
    payload: { piece: { id: PieceId.generate(), text }, after: null },
  };
  return { memo: referent, document, section, steps: text === "" ? steps : [...steps, write] };
};

/** Marks the topic `referent` as a relation, which links may then be labeled with. */
const markAsRelation = (referent: ReferentId): Step =>
  ({ target: { kind: "referent", id: referent }, kind: "markAsRelation", payload: {} });

/** Takes the relation mark off `referent`, once no link uses it. */
const unmarkAsRelation = (referent: ReferentId): Step =>
  ({ target: { kind: "referent", id: referent }, kind: "unmarkAsRelation", payload: {} });

/** Removes a property of a relation, such as its inverse or a broader relation, by deleting its link. */
const undefine = (link: LinkId): Step => ({ target: { kind: "link", id: link }, kind: "delete", payload: {} });

/**
 * Promotes the comment `referent` to a topic of `workspace`, the workspace of the document it comments on. Its
 * details and the annotation that points at it stay.
 */
const promote = (referent: ReferentId, workspace: WorkspaceId): Step =>
  ({ target: { kind: "referent", id: referent }, kind: "promote", payload: { parent: { kind: "workspace", id: workspace } } });

/** A link of a system kind between two referents, such as the inverse of a relation, labeled with `relation` if given. */
const between = (kind: string, from: ReferentId, to: ReferentId, relation?: ReferentId): Step => {
  const id = LinkId.generate();
  const ends = { source: { kind: "referent", id: from }, target: { kind: "referent", id: to } };
  return { target: { kind: "link", id }, kind: "create", payload: { id, kind, ...ends, ...(relation ? { relation } : {}) } };
};

/**
 * States `relation` from `subject` to `object` with a link between the two.
 * @example
 *   Annotate.relate(ichiro, spouse, hanako); // 一郎 -(配偶者)-> 花子
 */
const relate = (subject: ReferentId, relation: ReferentId, object: ReferentId): Step =>
  between(relationLink, subject, object, relation);

/** Makes `inverse` the inverse of `relation`, both ways: `relation` itself for a symmetric one, such as 兄弟. */
const defineInverse = (relation: ReferentId, inverse: ReferentId): Step => between(inverseOf, relation, inverse);

/** Makes `relation` a sub-relation of `broader`, such as 父親 of 親. */
const defineBroader = (relation: ReferentId, broader: ReferentId): Step => between(subRelationOf, relation, broader);

/** Changes the relation a link of kind `relation` states. */
const relabel = (link: LinkId, relation: ReferentId): Step =>
  ({ target: { kind: "link", id: link }, kind: "relabel", payload: { relation } });

/** Removes the relation a link of kind `relation` states, by deleting the link. */
const unrelate = (link: LinkId): Step => ({ target: { kind: "link", id: link }, kind: "delete", payload: {} });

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

/**
 * The commands of each way to annotate a span, to define relations, and to promote a referent, in the order they are
 * sent.
 */
export const Annotate = {
  toExisting, toNewTopic, comment, referentWithDetails, newMemo, newRelation, relate, defineInverse, defineBroader, relabel,
  unrelate, markAsRelation, unmarkAsRelation, undefine, promote,
};
