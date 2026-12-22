import type { PieceId } from "@/core/domain/id";
import { Piece, type CharRef } from "@/core/domain/model/Piece";
import { Placement } from "@/core/domain/editing/Placement";

/** One visible character of a text chunk and the reference a command uses for it. */
export type VisibleChar = { text: string; ref: CharRef };

const sameRef = (a: CharRef, b: CharRef): boolean => a.piece === b.piece && a.offset === b.offset;

/**
 * The visible characters of `placement`, in order. A piece whose text is unknown yet is left out, as
 * `PieceIndex.render` does.
 */
const of = (placement: Placement, pieceText: (id: PieceId) => string | undefined): VisibleChar[] =>
  Placement.visibleSpans(placement).flatMap((span) => {
    const text = pieceText(span.piece);
    if (text === undefined) return [];
    return Array.from(Piece.slice(text, span), (char, index) => ({
      text: char,
      ref: { piece: span.piece, offset: span.start + index },
    }));
  });

/** The index of `ref` in `chars`, or -1 when it is not visible. */
const indexOf = (chars: readonly VisibleChar[], ref: CharRef): number =>
  chars.findIndex((char) => sameRef(char.ref, ref));

/** The command payloads of one edit, sent to the text chunk in this order. */
export type EditCommand
  = | { kind: "removeRange"; payload: { from: CharRef; to: CharRef } }
    | { kind: "writeText"; payload: { piece: Piece; after: CharRef | null } };

/**
 * The commands that turn the text of `base` into `next`: the changed middle, between the longest common prefix and
 * suffix, is removed and the new middle is written in its place. The commands refer to the characters of `base`, so
 * they stay valid when other edits are accepted before them.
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
  const removedFrom = base[prefix];
  const removedTo = base[base.length - 1 - suffix];
  if (prefix < base.length - suffix && removedFrom && removedTo) {
    commands.push({ kind: "removeRange", payload: { from: removedFrom.ref, to: removedTo.ref } });
  }
  const inserted = nextChars.slice(prefix, nextChars.length - suffix).join("");
  if (inserted !== "") {
    const after = base[prefix - 1]?.ref ?? null;
    commands.push({ kind: "writeText", payload: { piece: { id: newPieceId(), text: inserted }, after } });
  }
  return commands;
};

/** The visible text of a text chunk as characters with their IDs, and the edits on it. */
export const VisibleText = { of, indexOf, diff };
