import { DomainEntity } from "@/shared/core/es/DomainEntity";

import type { DocumentId, ReferentId, TextChunkId } from "../id";

/**
 * A document: a title and the order of its text chunks. Text lives in each text chunk aggregate, so a reader loads
 * this order first and then only the text chunks in view.
 */
export type DocumentState = {
  id: DocumentId;
  title: string;
  parent: DocumentParent;
  chunks: readonly TextChunkId[];
};

/**
 * What a document belongs to: the referent its text describes. Every document is the details of a referent, a memo's
 * included, so a workspace holds documents through its referents.
 */
export type DocumentParent = { kind: "referent"; id: ReferentId };

type CreatePayload = { id: DocumentId; title: string; parent: DocumentParent };

export type DocumentError
  = | { kind: "chunkNotFound"; chunk: TextChunkId }
    | { kind: "chunkAlreadyAdded"; chunk: TextChunkId };

const Absent = DomainEntity.on<undefined>()(({ apply }) => ({
  created: apply<CreatePayload, DocumentState>(({ event }) => ({ ...event.payload, chunks: [] })),
}))((define) => ({
  create: define.handle<CreatePayload, ["created"]>()(({ command }) => ({
    ok: true,
    events: [{ kind: "created", payload: command.payload }],
  })),
}));

/** `chunks` with `chunk` inserted right after `after`, or at the start when `after` is `null`. */
const insertAfter = (chunks: readonly TextChunkId[], chunk: TextChunkId, after: TextChunkId | null): TextChunkId[] => {
  const index = after === null ? 0 : chunks.indexOf(after) + 1;
  return [...chunks.slice(0, index), chunk, ...chunks.slice(index)];
};

const Present = DomainEntity.on<DocumentState>()(({ apply }) => ({
  retitled: apply<{ title: string }>(({ state, event }) => ({ ...state, title: event.payload.title })),
  chunkAdded: apply<{ chunk: TextChunkId; after: TextChunkId | null }>(({ state, event }) => ({
    ...state,
    chunks: insertAfter(state.chunks, event.payload.chunk, event.payload.after),
  })),
  chunkMoved: apply<{ chunk: TextChunkId; after: TextChunkId | null }>(({ state, event }) => ({
    ...state,
    chunks: insertAfter(
      state.chunks.filter((id) => id !== event.payload.chunk),
      event.payload.chunk,
      event.payload.after,
    ),
  })),
  chunkRemoved: apply<{ chunk: TextChunkId }>(({ state, event }) => ({
    ...state,
    chunks: state.chunks.filter((id) => id !== event.payload.chunk),
  })),
}))((define) => {
  const missing = (state: DocumentState, ...ids: (TextChunkId | null)[]): DocumentError | undefined => {
    const id = ids.find((it) => it !== null && !state.chunks.includes(it));
    return id ? { kind: "chunkNotFound", chunk: id } : undefined;
  };
  return {
    retitle: define.handle<{ title: string }, ["retitled"]>()(({ command }) => ({
      ok: true,
      events: [{ kind: "retitled", payload: command.payload }],
    })),
    addChunk: define.handle<{ chunk: TextChunkId; after: TextChunkId | null }, ["chunkAdded"]>()<DocumentError>(
      ({ state, command }) => {
        const { chunk, after } = command.payload;
        if (state.chunks.includes(chunk)) return { ok: false, error: { kind: "chunkAlreadyAdded", chunk } };
        const error = missing(state, after);
        if (error) return { ok: false, error };
        return { ok: true, events: [{ kind: "chunkAdded", payload: command.payload }] };
      },
    ),
    moveChunk: define.handle<{ chunk: TextChunkId; after: TextChunkId | null }, ["chunkMoved"]>()<DocumentError>(
      ({ state, command }) => {
        const error = missing(state, command.payload.chunk, command.payload.after);
        if (error) return { ok: false, error };
        return { ok: true, events: [{ kind: "chunkMoved", payload: command.payload }] };
      },
    ),
    removeChunk: define.handle<{ chunk: TextChunkId }, ["chunkRemoved"]>()<DocumentError>(({ state, command }) => {
      const error = missing(state, command.payload.chunk);
      if (error) return { ok: false, error };
      return { ok: true, events: [{ kind: "chunkRemoved", payload: command.payload }] };
    }),
  };
});

/** The document aggregate. */
export const Document = DomainEntity.combine({
  parts: { absent: Absent, present: Present },
  getKind: (state) => (state === undefined ? "absent" : "present"),
});
