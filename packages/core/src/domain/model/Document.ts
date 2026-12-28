import { DomainEntity } from "@/shared/core/es/DomainEntity";

import type { BlockId, DocumentId, ReferentId, TextChunkId } from "../id";
import type { StyleRef } from "./Vocabulary";

export type BlockContent
  = | { kind: "text"; chunk: TextChunkId; style?: StyleRef }
    | { kind: "embed"; referent: ReferentId };

export type Block = { id: BlockId } & BlockContent;

export type DocumentState = {
  id: DocumentId;
  blocks: readonly Block[];
};

type CreatePayload = { id: DocumentId };

/** `chunkAlreadyPlaced`: the text chunk is in another block of the document. `notText`: only a text block is styled. */
export type DocumentError
  = | { kind: "blockNotFound"; block: BlockId }
    | { kind: "blockAlreadyAdded"; block: BlockId }
    | { kind: "chunkAlreadyPlaced"; chunk: TextChunkId }
    | { kind: "notText"; block: BlockId };

type AddPayload = { block: Block; after: BlockId | null };
type StylePayload = { block: BlockId; style: StyleRef | null };
type MovePayload = { block: BlockId; after: BlockId | null };
/** `content` is what the block held, so that a process reads the embed without the state of the document. */
type RemovedPayload = { block: BlockId; content: BlockContent };

const Absent = DomainEntity.on<undefined>()(({ apply }) => ({
  created: apply<CreatePayload, DocumentState>(({ event }) => ({ ...event.payload, blocks: [] })),
}))((define) => ({
  create: define.handle<CreatePayload, ["created"]>()(({ command }) => ({
    ok: true,
    events: [{ kind: "created", payload: command.payload }],
  })),
}));

/** At the start when `after` is `null`. */
const insertAfter = (blocks: readonly Block[], block: Block, after: BlockId | null): Block[] => {
  const index = after === null ? 0 : blocks.findIndex((it) => it.id === after) + 1;
  return [...blocks.slice(0, index), block, ...blocks.slice(index)];
};

const without = (blocks: readonly Block[], id: BlockId): Block[] => blocks.filter((it) => it.id !== id);

const contentOf = ({ id: _id, ...content }: Block): BlockContent => content;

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
    /** The text chunk of the block stays, out of the body. */
    removeBlock: define.handle<{ block: BlockId }, ["blockRemoved"]>()<DocumentError>(({ state, command }) => {
      const block = state.blocks.find((it) => it.id === command.payload.block);
      if (!block) return { ok: false, error: { kind: "blockNotFound", block: command.payload.block } };
      return { ok: true, events: [{ kind: "blockRemoved", payload: { block: block.id, content: contentOf(block) } }] };
    }),
  };
});

const chunksOf = (blocks: readonly Block[]): TextChunkId[] =>
  blocks.flatMap((block) => (block.kind === "text" ? [block.chunk] : []));

export const Document = DomainEntity.combine({
  parts: { absent: Absent, present: Present },
  getKind: (state) => (state === undefined ? "absent" : "present"),
});

export const Blocks = { chunksOf };
