import type { AnyAggregate } from "@/shared/core/es/runtime/Aggregate";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import { Blocks, Document, type DocumentState } from "../model/Document";
import type { DocumentId, PieceId, ReferentId, TextChunkId } from "../id";
import type { Piece } from "../model/Piece";
import { TextChunk, type TextChunkState } from "../editing/TextChunk";
import { PieceIndex } from "../editing/PieceIndex";
import { StyleRef } from "../model/Vocabulary";

/** How many characters (code points) a derived name keeps, the length of a summary. */
export const nameLength = 80;

/** What the index keeps of a referent: the document of its details, its derived name as stored, and whether it went. */
type ReferentEntry = { details?: DocumentId | undefined; derivedName?: string; deleted: boolean };

export type NameIndex = {
  /** Takes in a stored event, and gives the referents whose derived name it may change. */
  apply: (event: StoredEvent) => ReferentId[];
  /** The name `referent` derives from the body of its details now, or `undefined` when there is none. */
  derive: (referent: ReferentId) => string | undefined;
  /** The derived name `referent` holds in its stream, as far as the index has seen. */
  stored: (referent: ReferentId) => string | undefined;
  /** Whether `referent` is known and not deleted. */
  live: (referent: ReferentId) => boolean;
};

const document = Document as unknown as AnyAggregate;
const textChunk = TextChunk as unknown as AnyAggregate;

const kindOf = (stream: string): string => stream.slice(0, stream.indexOf(":"));
const idOf = (stream: string): string => stream.slice(stream.indexOf(":") + 1);

/** The first line of `text`, trimmed and cut to `nameLength` with an ellipsis, or `undefined` when it is empty. */
const firstLine = (text: string): string | undefined => {
  const line = Array.from(text.split("\n")[0]!.trim());
  if (line.length === 0) return undefined;
  return line.length > nameLength ? `${line.slice(0, nameLength).join("")}…` : line.join("");
};

/**
 * The name a body gives, from the text of its blocks: the first line of its heading, the first block when it is styled
 * `headingStyle`, else, while the heading is empty or there is none, the first line of its first other text block,
 * trimmed and cut to `nameLength` with an ellipsis. Only first lines are read, so edits further in never rename it.
 * `undefined` for a body with no text there.
 * @example
 *   derivedName(blocks, textOf); // "食品" for a body headed 「食品」
 */
export const derivedName = (blocks: DocumentState["blocks"], textOf: (chunk: TextChunkId) => string): string | undefined => {
  const first = blocks[0];
  const heading = first?.kind === "text" && StyleRef.is(first.style, "heading") ? first.chunk : undefined;
  const fromHeading = heading === undefined ? undefined : firstLine(textOf(heading));
  if (fromHeading !== undefined) return fromHeading;
  const body = Blocks.chunksOf(blocks).find((chunk) => chunk !== heading);
  return body === undefined ? undefined : firstLine(textOf(body));
};

/**
 * Creates an empty index of what derived names are read from: the documents and text chunks as stored, the text of
 * their pieces, and each referent's details and derived name. Like the discovery index, it is a server-side read model
 * owned by the one process that feeds it, so it keeps its maps in place; each state is built by its aggregate's own
 * `apply`.
 */
export const createNameIndex = (): NameIndex => {
  const documents = new Map<string, DocumentState>();
  const chunks = new Map<string, TextChunkState>();
  const pieces = new Map<PieceId, string>();
  const referents = new Map<string, ReferentEntry>();

  const ownerOf = (id: DocumentId | undefined): ReferentId[] => {
    const parent = id === undefined ? undefined : documents.get(id)?.parent.id;
    return parent === undefined ? [] : [parent];
  };

  const apply = (event: StoredEvent): ReferentId[] => {
    const id = idOf(event.stream);
    const payload = event.payload as Record<string, unknown>;
    switch (kindOf(event.stream)) {
      case "document":
        documents.set(id, document.apply(documents.get(id), event) as DocumentState);
        return ownerOf(id as DocumentId);
      case "textChunk": {
        if (event.kind === "textWritten") {
          const piece = payload.piece as Piece;
          pieces.set(piece.id, piece.text);
        }
        const state = textChunk.apply(chunks.get(id), event) as TextChunkState;
        chunks.set(id, state);
        return ownerOf(state.document);
      }
      case "referent": {
        const entry = referents.get(id) ?? { deleted: false };
        if (event.kind === "created" || event.kind === "described") {
          referents.set(id, { ...entry, details: payload.details as DocumentId | undefined });
          return [id as ReferentId];
        }
        if (event.kind === "nameDerived") {
          const { derivedName: _old, ...rest } = entry;
          referents.set(id, payload.name === null ? rest : { ...rest, derivedName: payload.name as string });
        }
        if (event.kind === "deleted") referents.set(id, { ...entry, deleted: true });
        return [];
      }
      default:
        return [];
    }
  };

  const textOf = (chunk: TextChunkId): string => {
    const state = chunks.get(chunk);
    return state ? PieceIndex.render(pieces, state.placement) : "";
  };

  const derive = (referent: ReferentId): string | undefined => {
    const details = referents.get(referent)?.details;
    const body = details === undefined ? undefined : documents.get(details);
    return body ? derivedName(body.blocks, textOf) : undefined;
  };

  return {
    apply,
    derive,
    stored: (referent) => referents.get(referent)?.derivedName,
    live: (referent) => referents.get(referent)?.deleted === false,
  };
};
