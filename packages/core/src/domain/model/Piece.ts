import type { PieceId } from "../id";

/** Offsets into a piece count Unicode code points, not UTF-16 code units, so that none splits a surrogate pair. */
export type Piece = {
  id: PieceId;
  text: string;
};

export type CharRef = {
  piece: PieceId;
  offset: number;
};

/** `start` is inclusive and `end` exclusive. */
export type Span = {
  piece: PieceId;
  start: number;
  end: number;
};

export const Piece = {
  /** In code points. */
  length: (text: string): number => Array.from(text).length,

  span: (piece: Piece): Span => ({ piece: piece.id, start: 0, end: Piece.length(piece.text) }),

  /**
   * @example
   *   Piece.slice("ab😀cd", { piece, start: 1, end: 3 }); // "b😀"
   */
  slice: (text: string, span: Span): string => Array.from(text).slice(span.start, span.end).join(""),
};
