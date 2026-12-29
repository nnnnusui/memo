import type { Placement } from "@/core/domain/editing/Placement";
import { charKey } from "@/core/domain/editing/TextChunk";
import type { PieceId } from "@/core/domain/id";
import type { CharRef } from "@/core/domain/model/Piece";

export type PlacedChar = { ref: CharRef; text: string; visible: boolean };

/** With those removed or moved out, in their places. A piece whose text is unknown is left out. */
const charsOf = (placement: Placement, pieceText: (id: PieceId) => string | undefined): PlacedChar[] =>
  placement.flatMap(({ span, state }) => {
    const text = pieceText(span.piece);
    if (text === undefined) return [];
    return Array.from(text).slice(span.start, span.end).map((char, index) => ({
      ref: { piece: span.piece, offset: span.start + index }, text: char, visible: state.kind === "visible",
    }));
  });

/** As `charKey` names them, in their order. */
const visibleKeys = (placement: Placement): string[] =>
  placement.flatMap(({ span, state }) => (state.kind === "visible"
    ? Array.from({ length: span.end - span.start }, (_, index) => charKey({ piece: span.piece, offset: span.start + index }))
    : []));

export const PlacedText = { charsOf, visibleKeys };
