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
   * Neighbors that follow each other in a piece join.
   * @example
   *   Piece.spansOf([{ piece: a, offset: 1 }, { piece: a, offset: 2 }, { piece: b, offset: 0 }]);
   *   // [{ piece: a, start: 1, end: 3 }, { piece: b, start: 0, end: 1 }]
   */
  spansOf: (chars: readonly CharRef[]): Span[] => {
    const spans: Span[] = [];
    for (const { piece, offset } of chars) {
      const last = spans.at(-1);
      if (last?.piece === piece && last.end === offset) last.end = offset + 1;
      else spans.push({ piece, start: offset, end: offset + 1 });
    }
    return spans;
  },

  /**
   * @example
   *   Piece.slice("ab😀cd", { piece, start: 1, end: 3 }); // "b😀"
   */
  slice: (text: string, span: Span): string => Array.from(text).slice(span.start, span.end).join(""),
};
