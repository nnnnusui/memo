import type { AnyEvent } from "@/shared/core/es/runtime/Event";
import type { PieceId } from "../id";
import { Piece } from "../text/Piece";
import { Placement } from "../text/Placement";

/** Piece text by piece ID, built from `textWritten` events. Pieces never change, so entries are only added. */
export type PieceIndex = ReadonlyMap<PieceId, string>;

/** `index` with the piece of `event` added, if it writes one. */
const apply = (index: PieceIndex, event: AnyEvent): PieceIndex => {
  if (event.kind !== "textWritten") return index;
  const { piece } = event.payload as { piece: Piece };
  if (index.has(piece.id)) return index;
  return new Map(index).set(piece.id, piece.text);
};

/** The visible text of `placement`. A piece missing from `index` renders as nothing. */
const render = (index: PieceIndex, placement: Placement): string =>
  Placement.visibleSpans(placement)
    .map((span) => {
      const text = index.get(span.piece);
      return text === undefined ? "" : Piece.slice(text, span);
    })
    .join("");

export const PieceIndex = {
  empty: new Map() as PieceIndex,
  apply,
  render,
};
