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

export type NestingMove = { kind: "wrap" | "join" | "split" | "leave"; placed: PlacedText };

type Body = Pick<BlockAt, "document" | "section">;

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

/** Into the place right after its section. */
const leave = (views: Views, { at, alone }: TextPlace): NestingMove | undefined => {
  const { previous, last } = aroundOf(views, at);
  if (alone) return { kind: "leave", placed: place(at, previous?.id ?? null, false) };
  return at.section && previous && last ? { kind: "leave", placed: place(at.section, at.section.block, false) } : undefined;
};

/** Out of the section into a new one after it, and from there, the only block of a section, out of that. */
const shallower = (views: Views, text: TextPlace): NestingMove | undefined => {
  const { at, alone } = text;
  const { previous, last } = aroundOf(views, at);
  if (alone) return leave(views, text);
  return at.section && previous && last ? { kind: "split", placed: place(at.section, at.section.block, true) } : undefined;
};

/** The way back of `shallower`. A section does not start with a section, so that no level is skipped. */
const deeper = (views: Views, { at, alone }: TextPlace): NestingMove | undefined => {
  const { previous } = aroundOf(views, at);
  if (!alone) return at.section && !previous ? undefined : { kind: "wrap", placed: place(at, previous?.id ?? null, true) };
  if (previous?.kind !== "embed") return undefined;
  const document = Details.of(previous.referent);
  const section = { document: at.document, block: previous.id, section: at.section };
  return { kind: "join", placed: place({ document, section }, blocksOf(views, document).at(-1)?.id ?? null, false) };
};

/**
 * How an empty text goes one step in or out at the end of sections, `undefined` where it cannot. What was at the old
 * place is still to be removed.
 */
export const Nesting = { place, placeOf, deeper, shallower, leave, remove };
