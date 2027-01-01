import { AliasId, BlockId, Details, type DocumentId, LinkId, PieceId, ReferentId, TextChunkId, type WorkspaceId } from "@/core/domain/id";
import type { Block } from "@/core/domain/model/Document";
import { type ReferentParent } from "@/core/domain/model/Referent";
import type { CharRef } from "@/core/domain/model/Piece";
import type { Target } from "@/shared/core/es/runtime/Command";
import { LinkKind, ReferentKind, StyleRef } from "@/core/domain/model/Vocabulary";

/** A command of a flow, in the order of the flow. */
export type Step = { target: Target; kind: string; payload: unknown };

/** `start` and `end` are inclusive. */
export type SelectedSpan = { chunk: TextChunkId; start: CharRef; end: CharRef; text: string };

/** Adds the block first when `after` is `null`. */
const newTextBlock = (document: DocumentId, after: BlockId | null, style?: StyleRef) => {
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

const writeAtStart = (chunk: TextChunkId, text: string): Step[] =>
  (text === "" ? [] : [{ target: { kind: "textChunk", id: chunk }, kind: "writeText", payload: { piece: { id: PieceId.generate(), text }, after: null } }]);

/** The one client that creates the referent creates its details too, so that no two race to create them. */
const referentWithDetails = (kind: string, label: string | undefined, parent: ReferentParent) => {
  const referent = ReferentId.generate();
  const document = Details.of(referent);
  const named = label === undefined ? {} : { label };
  const first = newTextBlock(document, null);
  const steps: Step[] = [
    {
      target: { kind: "referent", id: referent },
      kind: "create",
      payload: { id: referent, kind, ...named, parent },
    },
    { target: { kind: "document", id: document }, kind: "create", payload: { id: document } },
    ...first.steps,
  ];
  return { referent, document, chunk: first.chunk, block: first.block, steps };
};

/** The body starts with a heading block and a text block after it, so that the referent is named by its heading. */
const headed = (kind: string, parent: ReferentParent) => {
  const referent = ReferentId.generate();
  const document = Details.of(referent);
  const heading = newTextBlock(document, null, StyleRef.system("heading"));
  const body = newTextBlock(document, heading.block);
  const steps: Step[] = [
    { target: { kind: "referent", id: referent }, kind: "create", payload: { id: referent, kind, parent } },
    { target: { kind: "document", id: document }, kind: "create", payload: { id: document } },
    ...heading.steps,
    ...body.steps,
  ];
  return { referent, document, heading: heading.chunk, chunk: body.chunk, steps };
};

const mention = (span: SelectedSpan, referent: ReferentId, alias?: AliasId): Step => {
  const id = LinkId.generate();
  const target = alias ? { kind: "referent", id: referent, alias } : { kind: "referent", id: referent };
  const source = { kind: "text", chunk: span.chunk, start: span.start, end: span.end };
  return { target: { kind: "link", id }, kind: "create", payload: { id, kind: LinkKind.refersTo, source, target } };
};

/** What it refers to stays, and so does a relation stated along with it. */
const unannotate = (link: LinkId): Step => ({ target: { kind: "link", id: link }, kind: "delete", payload: {} });

/** Stated by a link of its own, from `subject`, the referent whose details hold the span. */
export type Relating = { subject: ReferentId; relation: ReferentId };

/**
 * `alias` is the one that the span reads as: an existing one by its ID, or `{ add: text }` for a new one. `relating`
 * also states a relation to the referent.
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

const toNewTopic = (span: SelectedSpan, workspace: WorkspaceId, relating?: Relating): Step[] => {
  const created = referentWithDetails(ReferentKind.topic, span.text, { kind: "workspace", id: workspace });
  const related = relating ? [relate(relating.subject, relating.relation, created.referent)] : [];
  return [...created.steps, mention(span, created.referent), ...related];
};

const newRelation = (label: string, workspace: WorkspaceId) => {
  const { referent, steps } = referentWithDetails(ReferentKind.topic, label, { kind: "workspace", id: workspace });
  return { relation: referent, steps: [...steps, markAsRelation(referent)] };
};

/**
 * With `title`, a heading block comes first, with `title` written into it.
 * @example
 *   const { memo, chunk, steps } = Annotate.newMemo(workspace, { text: "買い物" });
 *   const { heading } = Annotate.newMemo(workspace, { title: "買い物", text: "牛乳と卵" });
 */
const newMemo = (workspace: WorkspaceId, written: { title?: string; text?: string } = {}) => {
  const parent = { kind: "workspace", id: workspace } as const;
  const text = written.text ?? "";
  if (written.title === undefined) {
    const created = referentWithDetails(ReferentKind.memo, undefined, parent);
    const steps = [...created.steps, ...writeAtStart(created.chunk, text)];
    return { memo: created.referent, document: created.document, heading: undefined, chunk: created.chunk, steps };
  }
  const created = headed(ReferentKind.memo, parent);
  const steps = [...created.steps, ...writeAtStart(created.heading, written.title), ...writeAtStart(created.chunk, text)];
  return { memo: created.referent, document: created.document, heading: created.heading, chunk: created.chunk, steps };
};

/**
 * Adds the embed first when `after` is `null`. The body starts with a heading block with `headedSection`.
 * @example
 *   const { section, chunk, steps } = Annotate.newSection(document, null);
 */
const newSection = (document: DocumentId, after: BlockId | null, headedSection = false) => {
  const parent = { kind: "document", id: document } as const;
  const created = headedSection
    ? headed(ReferentKind.section, parent)
    : { ...referentWithDetails(ReferentKind.section, undefined, parent), heading: undefined };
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

/** For a block to move into, as a section without one cannot hold the focus. Adds the embed first when `after` is `null`. */
const newEmptySection = (document: DocumentId, after: BlockId | null) => {
  const section = ReferentId.generate();
  const body = Details.of(section);
  const embed = BlockId.generate();
  const parent: ReferentParent = { kind: "document", id: document };
  const steps: Step[] = [
    { target: { kind: "referent", id: section }, kind: "create", payload: { id: section, kind: ReferentKind.section, parent } },
    { target: { kind: "document", id: body }, kind: "create", payload: { id: body } },
    { target: { kind: "document", id: document }, kind: "addBlock", payload: { block: { id: embed, kind: "embed", referent: section }, after } },
  ];
  return { section, body, embed, steps };
};

/** `null` takes the style off. */
const styleBlock = (document: DocumentId, block: BlockId, style: StyleRef | null): Step =>
  ({ target: { kind: "document", id: document }, kind: "styleBlock", payload: { block, style } });

/**
 * Removing the embed of a section from the document it belongs to deletes the section; an embed elsewhere only goes.
 */
const removeBlock = (document: DocumentId, block: BlockId): Step =>
  ({ target: { kind: "document", id: document }, kind: "removeBlock", payload: { block } });

const moveBlock = (document: DocumentId, block: BlockId, after: BlockId | null): Step =>
  ({ target: { kind: "document", id: document }, kind: "moveBlock", payload: { block, after } });

/** Between two documents. Placed after the last of `previous` that is there. */
const moveBlockAcross = (block: Block, from: DocumentId, to: DocumentId, previous: readonly BlockId[]): Step[] => [
  { target: { kind: "document", id: to }, kind: "moveBlockIn", payload: { block, previous, from } },
  { target: { kind: "document", id: from }, kind: "moveBlockOut", payload: { block: block.id, to } },
];

const markAsRelation = (referent: ReferentId): Step =>
  ({ target: { kind: "referent", id: referent }, kind: "markAsRelation", payload: {} });

/** Only for a relation that no link uses. */
const unmarkAsRelation = (referent: ReferentId): Step =>
  ({ target: { kind: "referent", id: referent }, kind: "unmarkAsRelation", payload: {} });

const undefine = (link: LinkId): Step => ({ target: { kind: "link", id: link }, kind: "delete", payload: {} });

/** `workspace` has to be that of the document that the comment is on. */
const promote = (referent: ReferentId, workspace: WorkspaceId): Step =>
  ({ target: { kind: "referent", id: referent }, kind: "promote", payload: { parent: { kind: "workspace", id: workspace } } });

const between = (kind: string, from: ReferentId, to: ReferentId, relation?: ReferentId): Step => {
  const id = LinkId.generate();
  const ends = { source: { kind: "referent", id: from }, target: { kind: "referent", id: to } };
  return { target: { kind: "link", id }, kind: "create", payload: { id, kind, ...ends, ...(relation ? { relation } : {}) } };
};

/**
 * @example
 *   Annotate.relate(ichiro, spouse, hanako); // 一郎 -(配偶者)-> 花子
 */
const relate = (subject: ReferentId, relation: ReferentId, object: ReferentId): Step =>
  between(LinkKind.relation, subject, object, relation);

/** Holds both ways. `inverse` is `relation` itself for a symmetric one, such as 兄弟. */
const defineInverse = (relation: ReferentId, inverse: ReferentId): Step => between(LinkKind.inverseOf, relation, inverse);

const defineBroader = (relation: ReferentId, broader: ReferentId): Step => between(LinkKind.subRelationOf, relation, broader);

const relabel = (link: LinkId, relation: ReferentId): Step =>
  ({ target: { kind: "link", id: link }, kind: "relabel", payload: { relation } });

const unrelate = (link: LinkId): Step => ({ target: { kind: "link", id: link }, kind: "delete", payload: {} });

/** `document` is that of the span. */
const comment = (span: SelectedSpan, document: DocumentId, text: string): Step[] => {
  const created = referentWithDetails(ReferentKind.comment, span.text, { kind: "document", id: document });
  const write: Step = {
    target: { kind: "textChunk", id: created.chunk },
    kind: "writeText",
    payload: { piece: { id: PieceId.generate(), text }, after: null },
  };
  return [...created.steps, ...(text === "" ? [] : [write]), mention(span, created.referent)];
};

/** The commands of each operation, in the order they are to be sent. */
export const Annotate = {
  toExisting, toNewTopic, comment, unannotate, referentWithDetails, newMemo, newSection, newEmptySection, newTextBlock, styleBlock, removeBlock,
  moveBlock, moveBlockAcross, newRelation, relate, defineInverse, defineBroader, relabel,
  unrelate, markAsRelation, unmarkAsRelation, undefine, promote,
};
