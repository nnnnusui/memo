import type { AnyAggregate } from "@/shared/core/es/runtime/Aggregate";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import { Blocks, Document, type DocumentState } from "../model/Document";
import { Details, type DocumentId, type PieceId, type ReferentId, type TextChunkId } from "../id";
import { Piece } from "../model/Piece";
import { TextChunk, type TextChunkState } from "../editing/TextChunk";
import { PieceIndex } from "../editing/PieceIndex";
import { Placement } from "../editing/Placement";
import { StyleRef } from "../model/Vocabulary";

/** How many characters (code points) a derived name keeps, the length of a summary. */
export const nameLength = 80;

/** What the index keeps of a referent: its derived name as stored, and whether it went. */
type ReferentEntry = { derivedName?: string; deleted: boolean };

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
 * as the system's heading, else, while the heading is empty or there is none, the first line of its first other text
 * block, trimmed and cut to `nameLength` with an ellipsis. Only first lines are read, so edits further in never rename
 * it. `undefined` for a body with no text there.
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

/** How many characters of a line `leadingLine` reads, enough for a name after the spaces that are trimmed off it. */
const lineLength = 1000;

/**
 * The first line that `placement` shows, from the text of its pieces, for `derivedName` to read in place of the whole
 * text. `textOf` is asked only for the pieces up to there.
 */
export const leadingLine = (placement: Placement, textOf: (piece: PieceId) => string | undefined): string => {
  let line = "";
  for (const span of Placement.visibleSpans(placement)) {
    line += Piece.slice(textOf(span.piece) ?? "", span);
    if (line.includes("\n") || line.length > lineLength) break;
  }
  return Array.from(line.split("\n")[0]!).slice(0, lineLength).join("");
};

/**
 * Creates an empty index of what derived names are read from: the documents and text chunks as stored, the text of
 * their pieces, and each referent's derived name. Like the discovery index, it is a server-side read model
 * owned by the one process that feeds it, so it keeps its maps in place; each state is built by its aggregate's own
 * `apply`.
 */
export const createNameIndex = (): NameIndex => {
  const documents = new Map<string, DocumentState>();
  const chunks = new Map<string, TextChunkState>();
  const pieces = new Map<PieceId, string>();
  const referents = new Map<string, ReferentEntry>();

  const ownerOf = (id: DocumentId | undefined): ReferentId[] => {
    const owner = id === undefined ? undefined : Details.referentOf(id);
    return owner === undefined ? [] : [owner];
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
        if (event.kind === "created") {
          referents.set(id, entry);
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
    const body = referents.has(referent) ? documents.get(Details.of(referent)) : undefined;
    return body ? derivedName(body.blocks, textOf) : undefined;
  };

  return {
    apply,
    derive,
    stored: (referent) => referents.get(referent)?.derivedName,
    live: (referent) => referents.get(referent)?.deleted === false,
  };
};
