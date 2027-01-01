import { Details, type BlockId, type DocumentId, type TextChunkId } from "@/core/domain/id";
import type { Block, DocumentState } from "@/core/domain/model/Document";

import { Annotate, type Step } from "./Annotate";
import type { Views } from "./Referents";

/** A block in a body. `section` is where the section that has the body is embedded, `undefined` in the outermost. */
export type BlockAt = { document: DocumentId; block: BlockId; section: BlockAt | undefined };

/** `chunk` is that of the text block that takes the place of the empty one. */
export type NestingMove = { kind: "wrap" | "join" | "split" | "leave"; chunk: TextChunkId; steps: readonly Step[] };

const blocksOf = (views: Views, document: DocumentId): readonly Block[] =>
  (views.view({ kind: "document", id: document }) as DocumentState | undefined)?.blocks ?? [];

const placeOf = (views: Views, { document, block }: BlockAt) => {
  const blocks = blocksOf(views, document);
  const index = blocks.findIndex(({ id }) => id === block);
  return { previous: blocks[index - 1], first: index === 0, last: index === blocks.length - 1 };
};

/** A section goes with its only block, and so do those around it that have nothing else. */
const remove = (views: Views, at: BlockAt): Step[] => {
  const { first, last } = placeOf(views, at);
  return first && last && at.section ? remove(views, at.section) : [Annotate.removeBlock(at.document, at.block)];
};

/** Into the place right after its section. */
const leave = (views: Views, at: BlockAt): NestingMove | undefined => {
  const { first, last } = placeOf(views, at);
  if (!at.section || !last) return undefined;
  const { chunk, steps } = Annotate.newTextBlock(at.section.document, at.section.block);
  const left = first ? at.section : at;
  return { kind: "leave", chunk, steps: [...steps, Annotate.removeBlock(left.document, left.block)] };
};

/** Out of the section into a new one after it, and from there, the only block of a section, out of that. */
const shallower = (views: Views, at: BlockAt): NestingMove | undefined => {
  const { first, last } = placeOf(views, at);
  if (!at.section || !last) return undefined;
  if (first) return leave(views, at);
  const { chunk, steps } = Annotate.newSection(at.section.document, at.section.block);
  return { kind: "split", chunk, steps: [...steps, Annotate.removeBlock(at.document, at.block)] };
};

/** The way back of `shallower`. A section does not start with a section, so that no level is skipped. */
const deeper = (views: Views, at: BlockAt): NestingMove | undefined => {
  const { first, last } = placeOf(views, at);
  if (!at.section || !first) {
    const { chunk, steps } = Annotate.newSection(at.document, at.block);
    return { kind: "wrap", chunk, steps: [...steps, Annotate.removeBlock(at.document, at.block)] };
  }
  const { previous } = placeOf(views, at.section);
  if (!last || previous?.kind !== "embed") return undefined;
  const body = Details.of(previous.referent);
  const { chunk, steps } = Annotate.newTextBlock(body, blocksOf(views, body).at(-1)?.id ?? null);
  return { kind: "join", chunk, steps: [...steps, Annotate.removeBlock(at.section.document, at.section.block)] };
};

/** How an empty text goes one step in or out at the end of sections. `undefined` where it cannot. */
export const Nesting = { deeper, shallower, leave, remove };
