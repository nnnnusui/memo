import type { AnyAggregate } from "@/shared/core/es/runtime/Aggregate";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import { Blocks, Document, type DocumentState } from "../model/Document";
import { Details, type DocumentId, type PieceId, type ReferentId, type TextChunkId } from "../id";
import { Piece } from "../model/Piece";
import { TextChunk, type TextChunkState } from "../editing/TextChunk";
import { PieceIndex } from "../editing/PieceIndex";
import { Placement } from "../editing/Placement";
import { StyleRef } from "../model/Vocabulary";

export const nameLength = 80;

type ReferentEntry = { derivedName?: string; deleted: boolean };

export type NameIndex = {
  /** Returns the referents whose derived name the event may change. */
  apply: (event: StoredEvent) => ReferentId[];
  derive: (referent: ReferentId) => string | undefined;
  stored: (referent: ReferentId) => string | undefined;
  live: (referent: ReferentId) => boolean;
};

const document = Document as unknown as AnyAggregate;
const textChunk = TextChunk as unknown as AnyAggregate;

const kindOf = (stream: string): string => stream.slice(0, stream.indexOf(":"));
const idOf = (stream: string): string => stream.slice(stream.indexOf(":") + 1);

const firstLine = (text: string): string | undefined => {
  const line = Array.from(text.split("\n")[0]!.trim());
  if (line.length === 0) return undefined;
  return line.length > nameLength ? `${line.slice(0, nameLength).join("")}…` : line.join("");
};

/**
 * From the heading, or while that is empty or missing, from the first other text block. Only first lines are read, so
 * that edits further in never rename the body.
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

/** Enough for a name after the spaces that are trimmed off. */
const lineLength = 1000;

/** `textOf` is asked only for the pieces up to the end of the line. */
export const leadingLine = (placement: Placement, textOf: (piece: PieceId) => string | undefined): string => {
  let line = "";
  for (const span of Placement.visibleSpans(placement)) {
    line += Piece.slice(textOf(span.piece) ?? "", span);
    if (line.includes("\n") || line.length > lineLength) break;
  }
  return Array.from(line.split("\n")[0]!).slice(0, lineLength).join("");
};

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
