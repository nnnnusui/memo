import { Details, type BlockId, type DocumentId, type TextChunkId } from "@/core/domain/id";
import type { Block, DocumentState } from "@/core/domain/model/Document";

import { Annotate, type Step } from "./Annotate";
import type { Views } from "./Referents";

/** A block in a body. `section` is where the section that has the body is embedded, `undefined` in the outermost. */
export type BlockAt = { document: DocumentId; block: BlockId; section: BlockAt | undefined };

/** Of a text. `alone` is whether `at` is the embed of a section that is there for the text, which is its only block. */
export type TextPlace = { at: BlockAt; alone: boolean };

/** An empty text at a new place. `steps` add it there. */
export type PlacedText = TextPlace & { chunk: TextChunkId; steps: readonly Step[] };

/** A body where it is shown. */
export type Body = Pick<BlockAt, "document" | "section">;

/** In a body, at its start when `after` is `null`. */
export type Place = Body & { after: BlockId | null };

/** `alone` is whether the text goes into a new section at `to`. */
export type NestingMove = { kind: "wrap" | "join" | "split" | "leave"; to: Place; alone: boolean };

const blocksOf = (views: Views, document: DocumentId): readonly Block[] =>
  (views.view({ kind: "document", id: document }) as DocumentState | undefined)?.blocks ?? [];

const aroundOf = (views: Views, { document, block }: BlockAt) => {
  const blocks = blocksOf(views, document);
  const index = blocks.findIndex(({ id }) => id === block);
  return { previous: blocks[index - 1], first: index === 0, last: index === blocks.length - 1 };
};

/** `after` is `null` for the start. */
const place = ({ document, section }: Body, after: BlockId | null, alone: boolean): PlacedText => {
  if (alone) {
    const { embed, chunk, steps } = Annotate.newSection(document, after);
    return { at: { document, block: embed, section }, alone, chunk, steps };
  }
  const { block, chunk, steps } = Annotate.newTextBlock(document, after);
  return { at: { document, block, section }, alone, chunk, steps };
};

const placeOf = (views: Views, at: BlockAt): TextPlace => {
  const { first, last } = aroundOf(views, at);
  return first && last && at.section ? { at: at.section, alone: true } : { at, alone: false };
};

/** A section goes with its only block, and so do those around it that have nothing else. */
const remove = (views: Views, at: BlockAt): Step[] => {
  const { first, last } = aroundOf(views, at);
  return first && last && at.section ? remove(views, at.section) : [Annotate.removeBlock(at.document, at.block)];
};

/** Out of the section into a new one after it, and from there, the only block of a section, out of that. */
const shallower = (views: Views, { at, alone }: TextPlace): NestingMove | undefined => {
  const { previous, last } = aroundOf(views, at);
  if (alone) return { kind: "leave", to: { document: at.document, section: at.section, after: previous?.id ?? null }, alone: false };
  if (!at.section || !previous || !last) return undefined;
  const { document, section, block } = at.section;
  return { kind: "split", to: { document, section, after: block }, alone: true };
};

/** The way back of `shallower`. A section does not start with a section, so that no level is skipped. */
const deeper = (views: Views, { at, alone }: TextPlace): NestingMove | undefined => {
  const { previous } = aroundOf(views, at);
  if (!alone) {
    if (at.section && !previous) return undefined;
    return { kind: "wrap", to: { document: at.document, section: at.section, after: previous?.id ?? null }, alone: true };
  }
  if (previous?.kind !== "embed") return undefined;
  const document = Details.of(previous.referent);
  const section = { document: at.document, block: previous.id, section: at.section };
  return { kind: "join", to: { document, section, after: blocksOf(views, document).at(-1)?.id ?? null }, alone: false };
};

/**
 * How a text goes one step in or out at the end of sections, `undefined` where it cannot.
 */
export const Nesting = { blocksOf, place, placeOf, deeper, shallower, remove };
