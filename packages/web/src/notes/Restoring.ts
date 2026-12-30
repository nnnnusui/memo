import { Placement } from "@/core/domain/editing/Placement";
import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import type { BlockId, DocumentId, TextChunkId } from "@/core/domain/id";
import { Blocks, type Block, type DocumentState } from "@/core/domain/model/Document";
import type { LinkState } from "@/core/domain/model/Link";
import type { Span } from "@/core/domain/model/Piece";
import type { ReferentState } from "@/core/domain/model/Referent";

import type { Step } from "./Annotate";
import type { Views } from "./Referents";

const blocksOf = (views: Views, document: DocumentId): readonly Block[] | undefined =>
  (views.view({ kind: "document", id: document }) as DocumentState | undefined)?.blocks;

const placementOf = (views: Views, chunk: TextChunkId): Placement | undefined =>
  (views.view({ kind: "textChunk", id: chunk }) as TextChunkState | undefined)?.placement;

/** While a block of `document` holds it. */
const placementIn = (views: Views, document: DocumentId, chunk: TextChunkId): Placement | undefined =>
  (Blocks.chunksOf(blocksOf(views, document) ?? []).includes(chunk) ? placementOf(views, chunk) : undefined);

const restoreRange = (chunk: TextChunkId, spans: readonly Span[]): Step[] =>
  (spans.length === 0 ? [] : [{ target: { kind: "textChunk", id: chunk }, kind: "restoreRange", payload: { spans } }]);

const text = (views: Views, removed: { document: DocumentId; chunk: TextChunkId; spans: readonly Span[] }): Step[] => {
  const placement = placementIn(views, removed.document, removed.chunk);
  return placement ? restoreRange(removed.chunk, Placement.removedSpansIn(placement, removed.spans)) : [];
};

/** What has to come back for `block` to hold what it held. `undefined` while that is not known. */
const contentOf = (views: Views, block: Block, held: Placement | undefined): Step[] | undefined => {
  if (block.kind === "embed") {
    const referent = views.view({ kind: "referent", id: block.referent }) as ReferentState | undefined;
    if (!referent) return undefined;
    return referent.deleted ? [{ target: { kind: "referent", id: block.referent }, kind: "restore", payload: {} }] : [];
  }
  const placement = placementOf(views, block.chunk);
  return placement && restoreRange(block.chunk, Placement.removedSpansIn(placement, Placement.visibleSpans(held ?? [])));
};

/**
 * `held` is the text that the block had. `previous` are the blocks that came before it, in their order: it goes after
 * the last of them that is still there.
 */
const block = (views: Views, removed: {
  document: DocumentId;
  block: Block;
  held: Placement | undefined;
  previous: readonly BlockId[];
}): Step[] => {
  const blocks = blocksOf(views, removed.document);
  const own = removed.block;
  if (!blocks || blocks.some(({ id }) => id === own.id)) return [];
  if (own.kind === "text" && Blocks.chunksOf(blocks).includes(own.chunk)) return [];
  const content = contentOf(views, own, removed.held);
  if (!content) return [];
  const after = [...removed.previous].reverse().find((id) => blocks.some((it) => it.id === id)) ?? null;
  return [...content, { target: { kind: "document", id: removed.document }, kind: "addBlock", payload: { block: own, after } }];
};

/** `chunk` is where its text is. */
const annotation = (views: Views, removed: { document: DocumentId; chunk: TextChunkId; link: LinkState }): Step[] => {
  const now = views.view({ kind: "link", id: removed.link.id }) as LinkState | undefined;
  const placement = placementIn(views, removed.document, removed.chunk);
  if (!now?.deleted || !placement || now.source.kind !== "text") return [];
  const { start, end } = now.source;
  if (!Placement.isVisible(placement, start) || !Placement.isVisible(placement, end)) return [];
  return [{ target: { kind: "link", id: now.id }, kind: "restore", payload: {} }];
};

/**
 * The commands that bring back what was removed, in the order they are to be sent. None when it is not gone from the
 * present, or has no place there. `views` reads the present.
 */
export const Restoring = { text, block, annotation };
