import type { PieceId } from "@/core/domain/id";
import { Piece, type CharRef, type Span } from "@/core/domain/model/Piece";
import { Placement } from "@/core/domain/editing/Placement";

export type VisibleChar = { text: string; ref: CharRef };

const sameRef = (a: CharRef, b: CharRef): boolean => a.piece === b.piece && a.offset === b.offset;

/** A piece whose text is unknown yet is left out. */
const of = (placement: Placement, pieceText: (id: PieceId) => string | undefined): VisibleChar[] =>
  Placement.visibleSpans(placement).flatMap((span) => {
    const text = pieceText(span.piece);
    if (text === undefined) return [];
    return Array.from(Piece.slice(text, span), (char, index) => ({
      text: char,
      ref: { piece: span.piece, offset: span.start + index },
    }));
  });

/** -1 when `ref` is not visible. */
const indexOf = (chars: readonly VisibleChar[], ref: CharRef): number =>
  chars.findIndex((char) => sameRef(char.ref, ref));

type Run = { offset: number; length: number; at: number };

/**
 * As `indexOf`, for looking up many characters of the same `chars`.
 * @example
 *   const indexOf = VisibleText.indexIn(chars);
 *   links.map((link) => indexOf(link.source.start));
 */
const indexIn = (chars: readonly VisibleChar[]): ((ref: CharRef) => number) => {
  const runs = new Map<PieceId, Run[]>();
  let piece: PieceId | undefined;
  let run: Run | undefined;
  for (const [at, { ref }] of chars.entries()) {
    if (run && ref.piece === piece && ref.offset === run.offset + run.length) {
      run.length += 1;
      continue;
    }
    piece = ref.piece;
    run = { offset: ref.offset, length: 1, at };
    const known = runs.get(piece);
    if (known) known.push(run);
    else runs.set(piece, [run]);
  }
  return (ref) => {
    const found = runs.get(ref.piece)?.find(({ offset, length }) => ref.offset >= offset && ref.offset < offset + length);
    return found ? found.at + ref.offset - found.offset : -1;
  };
};

/** The indices of the first and the last character. */
export type Range = { start: number; end: number };

/**
 * Where what is left of a span shows in `chars`, those of `placement`. `undefined` when nothing of it does.
 * @example
 *   const rangeOf = VisibleText.rangeIn(placement, chars);
 *   links.map(({ source }) => rangeOf(source));
 */
const rangeIn = (placement: Placement, chars: readonly VisibleChar[]): ((ends: { start: CharRef; end: CharRef }) => Range | undefined) => {
  const at = indexIn(chars);
  const pieces = new Set(placement.map(({ span }) => span.piece));
  const between = (ends: { start: CharRef; end: CharRef }): Range | undefined => {
    const range = { start: at(ends.start), end: at(ends.end) };
    return range.start === -1 || range.end < range.start ? undefined : range;
  };
  return (ends) => {
    if (!pieces.has(ends.start.piece) || !pieces.has(ends.end.piece)) return undefined;
    const whole = between(ends);
    if (whole) return whole;
    const left = Placement.visibleEndsIn(placement, ends.start, ends.end);
    return left && between(left);
  };
};

/** In the order they are to be sent. */
export type EditCommand
  = | { kind: "removeRange"; payload: { spans: Span[] } }
    | { kind: "writeText"; payload: { piece: Piece; after: CharRef | null } };

/**
 * The changed middle, between the longest common prefix and suffix, is removed and the new middle is written in its
 * place. The commands refer to the characters of `base`, so they stay valid when other edits are accepted before them.
 * @example
 *   // base "Hello world", next "Hello, world": one writeText of "," after the "o" of "Hello"
 *   VisibleText.diff(base, "Hello, world", PieceId.generate);
 */
const diff = (base: readonly VisibleChar[], next: string, newPieceId: () => PieceId): EditCommand[] => {
  const nextChars = Array.from(next);
  const maxCommon = Math.min(base.length, nextChars.length);
  let prefix = 0;
  while (prefix < maxCommon && base[prefix]?.text === nextChars[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < maxCommon - prefix
    && base[base.length - 1 - suffix]?.text === nextChars[nextChars.length - 1 - suffix]
  ) suffix++;

  const commands: EditCommand[] = [];
  const removed = base.slice(prefix, base.length - suffix);
  if (removed.length > 0) commands.push({ kind: "removeRange", payload: { spans: Piece.spansOf(removed.map(({ ref }) => ref)) } });
  const inserted = nextChars.slice(prefix, nextChars.length - suffix).join("");
  if (inserted !== "") {
    const after = base[prefix - 1]?.ref ?? null;
    commands.push({ kind: "writeText", payload: { piece: { id: newPieceId(), text: inserted }, after } });
  }
  return commands;
};

/** What `base` shows after the commands that `diff` made of it, before anything else changes it. */
const edited = (base: readonly VisibleChar[], commands: readonly EditCommand[]): VisibleChar[] =>
  commands.reduce<VisibleChar[]>((chars, command) => {
    if (command.kind === "removeRange") {
      const { spans } = command.payload;
      return chars.filter(({ ref }) => !spans.some(({ piece, start, end }) => ref.piece === piece && start <= ref.offset && ref.offset < end));
    }
    const { piece, after } = command.payload;
    const at = after === null ? 0 : indexOf(chars, after) + 1;
    const written = Array.from(piece.text, (text, offset) => ({ text, ref: { piece: piece.id, offset } }));
    return [...chars.slice(0, at), ...written, ...chars.slice(at)];
  }, [...base]);

export const VisibleText = { of, indexOf, indexIn, rangeIn, diff, edited };
