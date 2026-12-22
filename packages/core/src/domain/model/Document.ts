import { DomainEntity } from "@/shared/core/es/DomainEntity";

import type { BlockId, DocumentId, ReferentId, TextChunkId } from "../id";
import type { StyleRef } from "./Vocabulary";

/**
 * What a block of a body holds: a text chunk with an optional style that says how it is shown, such as the
 * system's heading, or an embedded referent, such as a section, shown in place.
 */
export type BlockContent
  = | { kind: "text"; chunk: TextChunkId; style?: StyleRef }
    | { kind: "embed"; referent: ReferentId };

/** One block of a body, with an ID of its own, so it is placed, styled and moved by the document. */
export type Block = { id: BlockId } & BlockContent;

/**
 * A document: the body of the referent it describes, as an ordered list of blocks. Its ID is derived from the
 * referent's by `Details`, so each names the other without holding its ID, and text is followed up to its referent
 * without a query. Text lives in each text chunk aggregate, so a reader loads this order first and then only the text
 * chunks in view; an embed is a reference, read where it is shown. The document has no title: the referent's name
 * stands for it.
 *
 * `blocks` is the order of the body, and each text chunk's `document` its membership: two facts, not one held both
 * ways. The order is kept here, so one aggregate keeps a chunk in one block; which document a chunk belongs to is set
 * once on the chunk, as the scope access control checks, and a text block names only a chunk of its own document, by
 * `Checks.document`.
 */
export type DocumentState = {
  id: DocumentId;
  blocks: readonly Block[];
};

type CreatePayload = { id: DocumentId };

/**
 * Why a command on a document is refused. `chunkAlreadyPlaced`: the text chunk is in another block of the document.
 * `notText`: only a text block is styled.
 */
export type DocumentError
  = | { kind: "blockNotFound"; block: BlockId }
    | { kind: "blockAlreadyAdded"; block: BlockId }
    | { kind: "chunkAlreadyPlaced"; chunk: TextChunkId }
    | { kind: "notText"; block: BlockId };

type AddPayload = { block: Block; after: BlockId | null };
type StylePayload = { block: BlockId; style: StyleRef | null };
type MovePayload = { block: BlockId; after: BlockId | null };
/** The block removed, with what it held, so a process reads the embed without the document's state. */
type RemovedPayload = { block: BlockId; content: BlockContent };

const Absent = DomainEntity.on<undefined>()(({ apply }) => ({
  created: apply<CreatePayload, DocumentState>(({ event }) => ({ ...event.payload, blocks: [] })),
}))((define) => ({
  create: define.handle<CreatePayload, ["created"]>()(({ command }) => ({
    ok: true,
    events: [{ kind: "created", payload: command.payload }],
  })),
}));

/** `blocks` with `block` inserted right after `after`, or at the start when `after` is `null`. */
const insertAfter = (blocks: readonly Block[], block: Block, after: BlockId | null): Block[] => {
  const index = after === null ? 0 : blocks.findIndex((it) => it.id === after) + 1;
  return [...blocks.slice(0, index), block, ...blocks.slice(index)];
};

const without = (blocks: readonly Block[], id: BlockId): Block[] => blocks.filter((it) => it.id !== id);

/** `content` without the block's ID. */
const contentOf = ({ id: _id, ...content }: Block): BlockContent => content;

/** `block` styled with `style`, or with no style when it is `null`. */
const styled = (block: Block, style: StyleRef | null): Block => {
  if (block.kind !== "text") return block;
  const { style: _old, ...rest } = block;
  return style === null ? rest : { ...rest, style };
};

const Present = DomainEntity.on<DocumentState>()(({ apply }) => ({
  blockAdded: apply<AddPayload>(({ state, event }) => ({
    ...state,
    blocks: insertAfter(state.blocks, event.payload.block, event.payload.after),
  })),
  blockStyled: apply<StylePayload>(({ state, event }) => ({
    ...state,
    blocks: state.blocks.map((it) => (it.id === event.payload.block ? styled(it, event.payload.style) : it)),
  })),
  blockMoved: apply<MovePayload>(({ state, event }) => {
    const block = state.blocks.find((it) => it.id === event.payload.block)!;
    return { ...state, blocks: insertAfter(without(state.blocks, block.id), block, event.payload.after) };
  }),
  blockRemoved: apply<RemovedPayload>(({ state, event }) => ({ ...state, blocks: without(state.blocks, event.payload.block) })),
}))((define) => {
  const missing = (state: DocumentState, ...ids: (BlockId | null)[]): DocumentError | undefined => {
    const id = ids.find((it) => it !== null && !state.blocks.some((block) => block.id === it));
    return id ? { kind: "blockNotFound", block: id } : undefined;
  };
  return {
    /** Adds `block` after `after`, or first; a text chunk is in one block of a document at most. */
    addBlock: define.handle<AddPayload, ["blockAdded"]>()<DocumentError>(({ state, command }) => {
      const { block, after } = command.payload;
      if (state.blocks.some((it) => it.id === block.id)) return { ok: false, error: { kind: "blockAlreadyAdded", block: block.id } };
      if (block.kind === "text" && state.blocks.some((it) => it.kind === "text" && it.chunk === block.chunk)) {
        return { ok: false, error: { kind: "chunkAlreadyPlaced", chunk: block.chunk } };
      }
      const error = missing(state, after);
      if (error) return { ok: false, error };
      return { ok: true, events: [{ kind: "blockAdded", payload: command.payload }] };
    }),
    /** Styles a text block with `style`, or takes its style off when it is `null`. */
    styleBlock: define.handle<StylePayload, ["blockStyled"]>()<DocumentError>(({ state, command }) => {
      const block = state.blocks.find((it) => it.id === command.payload.block);
      if (!block) return { ok: false, error: { kind: "blockNotFound", block: command.payload.block } };
      if (block.kind !== "text") return { ok: false, error: { kind: "notText", block: block.id } };
      return { ok: true, events: [{ kind: "blockStyled", payload: command.payload }] };
    }),
    moveBlock: define.handle<MovePayload, ["blockMoved"]>()<DocumentError>(({ state, command }) => {
      const { block, after } = command.payload;
      // A block is not placed after itself: once it is taken out, `after` names no block.
      const error = missing(state, block, after) ?? (after === block ? { kind: "blockNotFound", block } as const : undefined);
      if (error) return { ok: false, error };
      return { ok: true, events: [{ kind: "blockMoved", payload: command.payload }] };
    }),
    /**
     * Removes a block. Its text chunk stays, out of the body; removing the embed of a section in the document it
     * belongs to deletes the section, by the `SectionRemoval` process.
     */
    removeBlock: define.handle<{ block: BlockId }, ["blockRemoved"]>()<DocumentError>(({ state, command }) => {
      const block = state.blocks.find((it) => it.id === command.payload.block);
      if (!block) return { ok: false, error: { kind: "blockNotFound", block: command.payload.block } };
      return { ok: true, events: [{ kind: "blockRemoved", payload: { block: block.id, content: contentOf(block) } }] };
    }),
  };
});

/** The text chunks of `blocks`, in the order of the body. */
const chunksOf = (blocks: readonly Block[]): TextChunkId[] =>
  blocks.flatMap((block) => (block.kind === "text" ? [block.chunk] : []));

/** The document aggregate. */
export const Document = DomainEntity.combine({
  parts: { absent: Absent, present: Present },
  getKind: (state) => (state === undefined ? "absent" : "present"),
});

export const Blocks = { chunksOf };
