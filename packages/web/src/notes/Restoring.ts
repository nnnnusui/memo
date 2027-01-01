import { Placement } from "@/core/domain/editing/Placement";
import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import type { BlockId, DocumentId, TextChunkId } from "@/core/domain/id";
import { Blocks, type Block, type DocumentState } from "@/core/domain/model/Document";
import type { LinkState } from "@/core/domain/model/Link";
import type { Span } from "@/core/domain/model/Piece";
import type { ReferentState } from "@/core/domain/model/Referent";

import type { Step } from "./Annotate";
import { Prediction } from "./Prediction";
import type { Views } from "./Referents";

const blocksOf = (views: Views, document: DocumentId): readonly Block[] | undefined =>
  (views.view({ kind: "document", id: document }) as DocumentState | undefined)?.blocks;

const placementOf = (views: Views, chunk: TextChunkId): Placement | undefined =>
  (views.view({ kind: "textChunk", id: chunk }) as TextChunkState | undefined)?.placement;

/** While a block of `document` holds it. */
const placementIn = (views: Views, document: DocumentId, chunk: TextChunkId): Placement | undefined =>
  (Blocks.chunksOf(blocksOf(views, document) ?? []).includes(chunk) ? placementOf(views, chunk) : undefined);

/** Whether what the block held went to another document, where a block holds it. */
const isElsewhere = (views: Views, document: DocumentId, block: Block): boolean => {
  if (block.kind === "text") return (views.view({ kind: "textChunk", id: block.chunk }) as TextChunkState | undefined)?.document !== document;
  const referent = views.view({ kind: "referent", id: block.referent }) as ReferentState | undefined;
  return referent?.kind === "section" && referent.parent.id !== document;
};

const restoreRange = (chunk: TextChunkId, spans: readonly Span[]): Step =>
  ({ target: { kind: "textChunk", id: chunk }, kind: "restoreRange", payload: { spans } });

const text = (views: Views, removed: { document: DocumentId; chunk: TextChunkId; spans: readonly Span[] }): readonly Step[] =>
  (placementIn(views, removed.document, removed.chunk) ? Prediction.of(views, [restoreRange(removed.chunk, removed.spans)]).steps : []);

/**
 * `held` is the text that the block had, and `previous` the blocks that came before it, in their order. None while it is
 * not known whether that text is still there.
 */
const block = (views: Views, removed: {
  document: DocumentId;
  block: Block;
  held: Placement | undefined;
  previous: readonly BlockId[];
}): readonly Step[] => {
  const { block: own, previous } = removed;
  if (isElsewhere(views, removed.document, own)) return [];
  const content = own.kind === "text" ? [restoreRange(own.chunk, Placement.visibleSpans(removed.held ?? []))] : [];
  const restore: Step = { target: { kind: "document", id: removed.document }, kind: "restoreBlock", payload: { block: own, previous } };
  const { steps } = Prediction.of(views, [...content, restore]);
  return steps.includes(restore) ? steps : [];
};

/** `chunk` is where its text is. */
const annotation = (views: Views, removed: { document: DocumentId; chunk: TextChunkId; link: LinkState }): readonly Step[] => {
  const now = views.view({ kind: "link", id: removed.link.id }) as LinkState | undefined;
  const placement = placementIn(views, removed.document, removed.chunk);
  if (!placement || now?.source.kind !== "text") return [];
  const { start, end } = now.source;
  if (!Placement.isVisible(placement, start) || !Placement.isVisible(placement, end)) return [];
  return Prediction.of(views, [{ target: { kind: "link", id: now.id }, kind: "restore", payload: {} }]).steps;
};

/**
 * The commands that bring back what was removed, in the order they are to be sent. None when it is not gone from the
 * present, or has no place there. `views` reads the present.
 */
export const Restoring = { text, block, annotation };
