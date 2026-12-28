import type { AnyEvent } from "@/shared/core/es/runtime/Event";
import type { PieceId } from "../id";
import { Piece } from "../model/Piece";
import { Placement } from "./Placement";

export type PieceIndex = ReadonlyMap<PieceId, string>;

const apply = (index: PieceIndex, event: AnyEvent): PieceIndex => {
  if (event.kind !== "textWritten") return index;
  const { piece } = event.payload as { piece: Piece };
  if (index.has(piece.id)) return index;
  return new Map(index).set(piece.id, piece.text);
};

/** A piece missing from `index` renders as nothing. */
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
