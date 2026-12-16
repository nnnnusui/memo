import type { PieceId } from "../id";

/**
 * A run of text written by one commit. A piece never changes once written; edits change only placement.
 *
 * Offsets into a piece count Unicode code points, not UTF-16 code units, so an offset never splits a surrogate pair.
 */
export type Piece = {
  id: PieceId;
  text: string;
};

/** One character: the piece it was written in and its code point offset there. */
export type CharRef = {
  piece: PieceId;
  offset: number;
};

/** The characters `start` (inclusive) to `end` (exclusive) of one piece. */
export type Span = {
  piece: PieceId;
  start: number;
  end: number;
};

export const Piece = {
  /** The number of characters (code points) in `text`. */
  length: (text: string): number => Array.from(text).length,

  /** The span of every character of `piece`. */
  span: (piece: Piece): Span => ({ piece: piece.id, start: 0, end: Piece.length(piece.text) }),

  /**
   * The text of `span`, given the full text of its piece.
   * @example
   *   Piece.slice("ab😀cd", { piece, start: 1, end: 3 }); // "b😀"
   */
  slice: (text: string, span: Span): string => Array.from(text).slice(span.start, span.end).join(""),
};
