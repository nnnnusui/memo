import type { PieceId } from "@/core/domain/id";
import type { CharRef, Piece } from "@/core/domain/text/Piece";
import type { Placement } from "@/core/domain/text/Placement";
import type { AnyCommand } from "@/shared/core/es/runtime/Command";

import type { VisibleChar } from "./VisibleText";

/** The status of one visible character: written and not yet accepted, or named by a rejected removal. */
export type CharStatus = "pending" | "rejected";

/** A rejected edit of a section, as the client session keeps it. */
export type RejectedEdit = { id: string; command: AnyCommand; error: unknown };

/**
 * What is shown in the text only for its status, after the visible character at index `after` (`-1` before the first):
 *
 * - `removing`: removed text that the server has not accepted the removal of yet.
 * - `rejectedWrite`: the text of a rejected write, with the means to send it again or discard it.
 * - `rejectedRemoval`: the means to send a rejected removal again or discard it, after the text it named.
 */
export type StatusOnly
  = | { kind: "removing"; key: string; after: number; text: string }
    | { kind: "rejectedWrite"; key: string; after: number; text: string; rejection: RejectedEdit }
    | { kind: "rejectedRemoval"; key: string; after: number; rejection: RejectedEdit };

/** The status of the client's own edits of a section's text, as `EditStatus.of` finds it. */
export type EditStatus = {
  /** The status of each visible character, by its index; `undefined` for text that is settled. */
  chars: readonly (CharStatus | undefined)[];
  /** In the order to show them; those after the same character in the order they come. */
  statusOnly: readonly StatusOnly[];
};

const keyOf = (ref: CharRef): string => `${ref.piece}:${ref.offset}`;

/** The characters of `placement` in order, with whether each is visible, skipping pieces whose text is unknown. */
const charsOf = (placement: Placement, pieceText: (id: PieceId) => string | undefined) =>
  placement.flatMap((entry) => {
    const text = pieceText(entry.span.piece);
    if (text === undefined) return [];
    const all = Array.from(text);
    return Array.from({ length: entry.span.end - entry.span.start }, (_, index) => {
      const offset = entry.span.start + index;
      return { ref: { piece: entry.span.piece, offset }, text: all[offset] ?? "", visible: entry.state.kind === "visible" };
    });
  });

/**
 * The status of the edits of a section: the characters the predicted placement shows and the confirmed one does not
 * are pending writing; those the confirmed placement shows and the predicted one does not are shown in place as
 * pending removal; and each rejected edit goes where the characters its command names are.
 *
 * - A rejected write goes after the character it was written after, or after the last visible one before it when that
 *   one is not visible; a write of a character that is not placed here goes at the end.
 * - A rejected removal marks the visible characters it named, and its means go after the last of them.
 * @example
 *   // "ab" confirmed, "b" removed and "c" written after "a", both pending
 *   EditStatus.of({ predicted, confirmed, chars, pieceText, rejected: [] });
 *   // chars: [undefined, "pending"] for "a" and "c"; statusOnly: a `removing` "b" after "c"
 */
const of = (p: {
  predicted: Placement;
  confirmed: Placement | undefined;
  chars: readonly VisibleChar[];
  pieceText: (id: PieceId) => string | undefined;
  rejected: readonly RejectedEdit[];
}): EditStatus => {
  const indexOf = new Map(p.chars.map((char, index) => [keyOf(char.ref), index]));
  const confirmedVisible = new Set(
    charsOf(p.confirmed ?? [], p.pieceText).filter((char) => char.visible).map((char) => keyOf(char.ref)),
  );
  const status: (CharStatus | undefined)[] = p.chars.map(() => undefined);
  const statusOnly: StatusOnly[] = [];
  // Where text after each placed character goes: after the last visible character up to it.
  const anchorOf = new Map<string, number>();
  const order = new Map<string, number>();

  let last = -1;
  for (const [position, char] of charsOf(p.predicted, p.pieceText).entries()) {
    const key = keyOf(char.ref);
    order.set(key, position);
    const index = indexOf.get(key);
    if (char.visible && index !== undefined) {
      last = index;
      if (p.confirmed !== undefined && !confirmedVisible.has(key)) status[index] = "pending";
    } else if (!char.visible && confirmedVisible.has(key)) {
      const previous = statusOnly.at(-1);
      if (previous?.kind === "removing" && previous.after === last) previous.text += char.text;
      else statusOnly.push({ kind: "removing", key: `removing:${key}`, after: last, text: char.text });
    }
    anchorOf.set(key, last);
  }

  for (const rejection of p.rejected) {
    const { kind, payload } = rejection.command;
    if (kind === "writeText") {
      const { piece, after } = payload as { piece: Piece; after: CharRef | null };
      const anchor = after === null ? -1 : (anchorOf.get(keyOf(after)) ?? p.chars.length - 1);
      statusOnly.push({ kind: "rejectedWrite", key: `rejected:${rejection.id}`, after: anchor, text: piece.text, rejection });
    } else if (kind === "removeRange") {
      const { from, to } = payload as { from: CharRef; to: CharRef };
      const start = order.get(keyOf(from));
      const end = order.get(keyOf(to));
      if (start === undefined || end === undefined) continue;
      for (const [key, position] of order) {
        const index = indexOf.get(key);
        if (position >= start && position <= end && index !== undefined) status[index] = "rejected";
      }
      statusOnly.push({ kind: "rejectedRemoval", key: `rejected:${rejection.id}`, after: anchorOf.get(keyOf(to)) ?? -1, rejection });
    }
  }
  return { chars: status, statusOnly };
};

/** The status of the client's own text edits, to show in the text. */
export const EditStatus = { of };
