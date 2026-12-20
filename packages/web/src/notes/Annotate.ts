import { AliasId, BlockId, DocumentId, LinkId, PieceId, ReferentId, TextChunkId, type WorkspaceId } from "@/core/domain/id";
import { inverseOf, refersTo, relation as relationLink, subRelationOf } from "@/core/domain/link/LinkKind";
import { commentKind, memoKind, sectionKind, topicKind, type ReferentParent } from "@/core/domain/referent/Referent";
import { headingStyle } from "@/core/domain/style/Style";
import type { CharRef } from "@/core/domain/text/Piece";
import type { Target } from "@/shared/core/es/runtime/Command";

/** One command of a flow, sent to `target` in the order of the flow. */
export type Step = { target: Target; kind: string; payload: unknown };

/**
 * A selected span of visible text: the text chunk it was selected in, its first and last characters, both inclusive,
 * and its text.
 */
export type SelectedSpan = { chunk: TextChunkId; start: CharRef; end: CharRef; text: string };

/**
 * Adds a text block of a new text chunk to `document` after the block `after`, or first, styled with `style` when it
 * is given.
 */
const newTextBlock = (document: DocumentId, after: BlockId | null, style?: ReferentId) => {
  const chunk = TextChunkId.generate();
  const block = BlockId.generate();
  const styled = style === undefined ? {} : { style };
  const steps: Step[] = [
    { target: { kind: "textChunk", id: chunk }, kind: "create", payload: { id: chunk, document } },
    {
      target: { kind: "document", id: document },
      kind: "addBlock",
      payload: { block: { id: block, kind: "text", chunk, ...styled }, after },
    },
  ];
  return { chunk, block, steps };
};

/** The step that writes `text` at the start of `chunk`, or none when it is empty. */
const writeAtStart = (chunk: TextChunkId, text: string): Step[] =>
  (text === "" ? [] : [{ target: { kind: "textChunk", id: chunk }, kind: "writeText", payload: { piece: { id: PieceId.generate(), text }, after: null } }]);

/**
 * Creates a referent with its details: the referent, which names the document as its details, the document, and its
 * first block, a text block of a new text chunk. `label` is left out when it is `undefined`. The details are created
 * with the referent, by the one client that creates it, so no two clients race to create them. The details document
 * belongs to the referent, so whoever may change the referent's own comment may write its details.
 */
const referentWithDetails = (kind: string, label: string | undefined, parent: ReferentParent) => {
  const referent = ReferentId.generate();
  const document = DocumentId.generate();
  const named = label === undefined ? {} : { label };
  const first = newTextBlock(document, null);
  const steps: Step[] = [
    {
      target: { kind: "referent", id: referent },
      kind: "create",
      payload: { id: referent, kind, ...named, parent, details: document },
    },
    { target: { kind: "document", id: document }, kind: "create", payload: { id: document, parent: { kind: "referent", id: referent } } },
    ...first.steps,
  ];
  return { referent, document, chunk: first.chunk, block: first.block, steps };
};

/**
 * Creates a referent of `kind` without a label, whose body starts with a heading block and a text block after it, so
 * it is named by what its heading says.
 */
const headed = (kind: string, parent: ReferentParent) => {
  const referent = ReferentId.generate();
  const document = DocumentId.generate();
  const heading = newTextBlock(document, null, headingStyle);
  const body = newTextBlock(document, heading.block);
  const steps: Step[] = [
    { target: { kind: "referent", id: referent }, kind: "create", payload: { id: referent, kind, parent, details: document } },
    { target: { kind: "document", id: document }, kind: "create", payload: { id: document, parent: { kind: "referent", id: referent } } },
    ...heading.steps,
    ...body.steps,
  ];
  return { referent, document, heading: heading.chunk, chunk: body.chunk, steps };
};

/** The `refersTo` link from `span` to `referent`, naming `alias` when the span reads as one. */
const mention = (span: SelectedSpan, referent: ReferentId, alias?: AliasId): Step => {
  const id = LinkId.generate();
  const target = alias ? { kind: "referent", id: referent, alias } : { kind: "referent", id: referent };
  const source = { kind: "text", chunk: span.chunk, start: span.start, end: span.end };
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
 * Creates a memo of `workspace`: a referent of kind `memo` without a label, whose details are its text, one text block
 * with `text` written into it when it is not empty, so the memo is named by its first line. With `title`, a heading
 * block that titles it comes first, with `title` written into it.
 * @example
 *   const { memo, chunk, steps } = Annotate.newMemo(workspace, { text: "買い物" });
 *   const { heading } = Annotate.newMemo(workspace, { title: "買い物", text: "牛乳と卵" });
 */
const newMemo = (workspace: WorkspaceId, written: { title?: string; text?: string } = {}) => {
  const parent = { kind: "workspace", id: workspace } as const;
  const text = written.text ?? "";
  if (written.title === undefined) {
    const created = referentWithDetails(memoKind, undefined, parent);
    const steps = [...created.steps, ...writeAtStart(created.chunk, text)];
    return { memo: created.referent, document: created.document, heading: undefined, chunk: created.chunk, steps };
  }
  const created = headed(memoKind, parent);
  const steps = [...created.steps, ...writeAtStart(created.heading, written.title), ...writeAtStart(created.chunk, text)];
  return { memo: created.referent, document: created.document, heading: created.heading, chunk: created.chunk, steps };
};

/**
 * Adds a section to `document` after the block `after`, or first: a referent of kind `section` that belongs to the
 * document, with its body as its details, and the embed that shows it in the document. Its body holds one text block,
 * or with `headedSection` a heading block and a text block after it.
 * @example
 *   const { section, chunk, steps } = Annotate.newSection(document, null);
 */
const newSection = (document: DocumentId, after: BlockId | null, headedSection = false) => {
  const parent = { kind: "document", id: document } as const;
  const created = headedSection
    ? headed(sectionKind, parent)
    : { ...referentWithDetails(sectionKind, undefined, parent), heading: undefined };
  const embed = BlockId.generate();
  const add: Step = {
    target: { kind: "document", id: document },
    kind: "addBlock",
    payload: { block: { id: embed, kind: "embed", referent: created.referent }, after },
  };
  return {
    section: created.referent,
    body: created.document,
    heading: created.heading,
    chunk: created.chunk,
    embed,
    steps: [...created.steps, add],
  };
};

/** Styles the text block `block` of `document` with `style`, or takes its style off with `null`. */
const styleBlock = (document: DocumentId, block: BlockId, style: ReferentId | null): Step =>
  ({ target: { kind: "document", id: document }, kind: "styleBlock", payload: { block, style } });

/**
 * Removes the block `block` from `document`. Removing the embed of a section from the document it belongs to deletes
 * the section; an embed elsewhere only goes.
 */
const removeBlock = (document: DocumentId, block: BlockId): Step =>
  ({ target: { kind: "document", id: document }, kind: "removeBlock", payload: { block } });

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
    target: { kind: "textChunk", id: created.chunk },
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
  toExisting, toNewTopic, comment, referentWithDetails, newMemo, newSection, newTextBlock, styleBlock, removeBlock, newRelation, relate, defineInverse, defineBroader, relabel,
  unrelate, markAsRelation, unmarkAsRelation, undefine, promote,
};
