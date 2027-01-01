import { DomainEntity } from "@/shared/core/es/DomainEntity";

import type { BlockId, DocumentId, ReferentId, TextChunkId } from "../id";
import { StyleRef } from "./Vocabulary";

export type BlockContent
  = | { kind: "text"; chunk: TextChunkId; style?: StyleRef }
    | { kind: "embed"; referent: ReferentId };

export type Block = { id: BlockId } & BlockContent;

export type DocumentState = {
  id: DocumentId;
  blocks: readonly Block[];
};

type CreatePayload = { id: DocumentId };

/**
 * `chunkAlreadyPlaced`: the text chunk is in another block of the document. `notText`: only a text block is styled.
 * `changedSince`: the style is not the `from` that the command names.
 */
export type DocumentError
  = | { kind: "blockNotFound"; block: BlockId }
    | { kind: "blockAlreadyAdded"; block: BlockId }
    | { kind: "chunkAlreadyPlaced"; chunk: TextChunkId }
    | { kind: "notText"; block: BlockId }
    | { kind: "changedSince" };

type AddPayload = { block: Block; after: BlockId | null };
/** `previous` are the blocks that were before it, in their order. */
type RestorePayload = { block: Block; previous: BlockId[] };
type StylePayload = { block: BlockId; style: StyleRef | null };
/** With `from`, only while that is the style, `null` for none. */
type StyleFromPayload = StylePayload & { from?: StyleRef | null };
type MovePayload = { block: BlockId; after: BlockId | null };
/** `from` is the document that the block comes from. */
type MoveInPayload = RestorePayload & { from: DocumentId };
type MovedInPayload = AddPayload & { from: DocumentId };
/** `to` is the document that the block went to. */
type MoveOutPayload = { block: BlockId; to: DocumentId };
/** `content` is what the block held, so that a process reads the embed without the state of the document. */
type RemovedPayload = { block: BlockId; content: BlockContent };
type MovedOutPayload = RemovedPayload & { to: DocumentId };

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

const sameStyle = (a: StyleRef | null, b: StyleRef | null): boolean => (a && StyleRef.key(a)) === (b && StyleRef.key(b));

const Present = DomainEntity.on<DocumentState>()(({ apply }) => ({
  blockAdded: apply<AddPayload>(({ state, event }) => ({
    ...state,
    blocks: insertAfter(state.blocks, event.payload.block, event.payload.after),
  })),
  // Apart from `blockAdded`, as only what comes back brings its section back.
  blockRestored: apply<AddPayload>(({ state, event }) => ({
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
  // Apart from `blockAdded` and `blockRemoved`, as what the block holds neither comes to be nor goes.
  blockMovedIn: apply<MovedInPayload>(({ state, event }) => ({
    ...state,
    blocks: insertAfter(state.blocks, event.payload.block, event.payload.after),
  })),
  blockMovedOut: apply<MovedOutPayload>(({ state, event }) => ({ ...state, blocks: without(state.blocks, event.payload.block) })),
}))((define) => {
  const missing = (state: DocumentState, ...ids: (BlockId | null)[]): DocumentError | undefined => {
    const id = ids.find((it) => it !== null && !state.blocks.some((block) => block.id === it));
    return id ? { kind: "blockNotFound", block: id } : undefined;
  };
  const taken = (state: DocumentState, block: Block): DocumentError | undefined => {
    if (state.blocks.some((it) => it.id === block.id)) return { kind: "blockAlreadyAdded", block: block.id };
    return block.kind === "text" && state.blocks.some((it) => it.kind === "text" && it.chunk === block.chunk)
      ? { kind: "chunkAlreadyPlaced", chunk: block.chunk }
      : undefined;
  };
  /** The last of `previous` that is still there. */
  const lastOf = (state: DocumentState, previous: readonly BlockId[]): BlockId | null =>
    previous.filter((id) => state.blocks.some((it) => it.id === id)).at(-1) ?? null;
  return {
    addBlock: define.handle<AddPayload, ["blockAdded"]>()<DocumentError>(({ state, command }) => {
      const { block, after } = command.payload;
      const error = taken(state, block) ?? missing(state, after);
      if (error) return { ok: false, error };
      return { ok: true, events: [{ kind: "blockAdded", payload: command.payload }] };
    }),
    /** After the last of `previous` that is still there, and at the start when none is. */
    restoreBlock: define.handle<RestorePayload, ["blockRestored"]>()<DocumentError>(({ state, command }) => {
      const { block, previous } = command.payload;
      const error = taken(state, block);
      if (error) return { ok: false, error };
      return { ok: true, events: [{ kind: "blockRestored", payload: { block, after: lastOf(state, previous) } }] };
    }),
    styleBlock: define.handle<StyleFromPayload, ["blockStyled"]>()<DocumentError>(({ state, command }) => {
      const { style, from } = command.payload;
      const block = state.blocks.find((it) => it.id === command.payload.block);
      if (!block) return { ok: false, error: { kind: "blockNotFound", block: command.payload.block } };
      if (block.kind !== "text") return { ok: false, error: { kind: "notText", block: block.id } };
      if (from !== undefined && !sameStyle(from, block.style ?? null)) return { ok: false, error: { kind: "changedSince" } };
      return { ok: true, events: [{ kind: "blockStyled", payload: { block: block.id, style } }] };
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
    /** Placed as by `restoreBlock`. */
    moveBlockIn: define.handle<MoveInPayload, ["blockMovedIn"]>()<DocumentError>(({ state, command }) => {
      const { block, previous, from } = command.payload;
      const error = taken(state, block);
      if (error) return { ok: false, error };
      return { ok: true, events: [{ kind: "blockMovedIn", payload: { block, after: lastOf(state, previous), from } }] };
    }),
    moveBlockOut: define.handle<MoveOutPayload, ["blockMovedOut"]>()<DocumentError>(({ state, command }) => {
      const { to } = command.payload;
      const block = state.blocks.find((it) => it.id === command.payload.block);
      if (!block) return { ok: false, error: { kind: "blockNotFound", block: command.payload.block } };
      return { ok: true, events: [{ kind: "blockMovedOut", payload: { block: block.id, content: contentOf(block), to } }] };
    }),
  };
});

const chunksOf = (blocks: readonly Block[]): TextChunkId[] =>
  blocks.flatMap((block) => (block.kind === "text" ? [block.chunk] : []));

const Combined = DomainEntity.combine({
  parts: { absent: Absent, present: Present },
  getKind: (state) => (state === undefined ? "absent" : "present"),
});

const before = (state: DocumentState, block: BlockId): BlockId[] =>
  state.blocks.slice(0, state.blocks.findIndex((it) => it.id === block)).map(({ id }) => id);

export const Document = DomainEntity.revertible(Combined, {
  created: () => [],
  blockAdded: ({ event }) => [{ kind: "removeBlock", payload: { block: event.payload.block.id } }],
  blockRestored: ({ event }) => [{ kind: "removeBlock", payload: { block: event.payload.block.id } }],
  blockRemoved: ({ state, event: { payload: { block, content } } }) =>
    [{ kind: "restoreBlock", payload: { block: { id: block, ...content }, previous: before(state, block) } }],
  blockStyled: ({ state, event: { payload: { block, style: from } } }) => {
    const known = state.blocks.find((it) => it.id === block);
    return [{ kind: "styleBlock", payload: { block, style: (known?.kind === "text" && known.style) || null, from } }];
  },
  blockMoved: ({ state, event: { payload: { block } } }) =>
    [{ kind: "moveBlock", payload: { block, after: before(state, block).at(-1) ?? null } }],
  blockMovedIn: ({ event: { payload: { block, from } } }) => [{ kind: "moveBlockOut", payload: { block: block.id, to: from } }],
  blockMovedOut: ({ state, event: { payload: { block, content, to } } }) =>
    [{ kind: "moveBlockIn", payload: { block: { id: block, ...content }, previous: before(state, block), from: to } }],
});

export const Blocks = { chunksOf };
