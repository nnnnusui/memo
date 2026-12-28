import type { PieceId } from "@/core/domain/id";
import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import type { CharRef } from "@/core/domain/model/Piece";
import type { Placement } from "@/core/domain/editing/Placement";
import { Layers } from "@/shared/core/app/client/Layers";
import type { Layer } from "@/shared/core/app/client/Replica";
import type { AnyCommand } from "@/shared/core/es/runtime/Command";

import type { VisibleChar } from "./VisibleText";

export type CharStatus = { kind: "pending" } | { kind: "rejected"; rejection: RejectedEdit };

export type RejectedEdit = { id: string; command: AnyCommand; error: unknown };

/**
 * `after` is the index of the visible character that it is shown after, `-1` before the first.
 *
 * - `removing`: removed text whose removal the server has not accepted yet.
 * - `rejectedWrite`: the text of a rejected write.
 */
export type StatusOnly
  = | { kind: "removing"; key: string; after: number; text: string }
    | { kind: "rejectedWrite"; key: string; after: number; text: string; rejection: RejectedEdit };

export type EditStatus = {
  /** By the index of each visible character; `undefined` for text that is settled. */
  chars: readonly (CharStatus | undefined)[];
  /** In the order to show them. */
  statusOnly: readonly StatusOnly[];
};

const keyOf = (ref: CharRef): string => `${ref.piece}:${ref.offset}`;

const pending: CharStatus = { kind: "pending" };

/** Skips pieces whose text is unknown. */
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

const visibleKeys = (state: unknown): string[] =>
  (state as TextChunkState).placement.flatMap((entry) =>
    entry.state.kind !== "visible"
      ? []
      : Array.from({ length: entry.span.end - entry.span.start }, (_, index) => keyOf({ piece: entry.span.piece, offset: entry.span.start + index })));

/**
 * Text that is shown for its status alone goes where the placement with every layer has it, after the last visible
 * character before it. A rejected command that `rejectionOf` does not know is left out.
 * @example
 *   // "ab" confirmed, "b" removed and "c" written after "a", both pending
 *   EditStatus.of({ layers, chars, pieceText, rejectionOf });
 *   // chars: [undefined, { kind: "pending" }] for "a" and "c"; statusOnly: a `removing` "b" after "c"
 */
const of = (p: {
  layers: readonly Layer[];
  chars: readonly VisibleChar[];
  pieceText: (id: PieceId) => string | undefined;
  rejectionOf: (command: string) => RejectedEdit | undefined;
}): EditStatus => {
  const top = p.layers.at(-1)?.state as TextChunkState | undefined;
  if (!top) return { chars: p.chars.map(() => undefined), statusOnly: [] };
  const parts = Layers.partsOf(p.layers, visibleKeys);
  const indexOf = new Map(p.chars.map((char, index) => [keyOf(char.ref), index]));
  const status: (CharStatus | undefined)[] = p.chars.map(() => undefined);
  const statusOnly: StatusOnly[] = [];

  let last = -1;
  for (const char of charsOf(top.placement, p.pieceText)) {
    const key = keyOf(char.ref);
    const origin = parts.get(key);
    if (!origin) continue;
    const index = indexOf.get(key);
    if (index !== undefined) {
      last = index;
      const rejection = origin.removed?.layer === "rejected" ? p.rejectionOf(origin.removed.command) : undefined;
      if (rejection) status[index] = { kind: "rejected", rejection };
      else if (origin.added?.layer === "pending") status[index] = pending;
      continue;
    }
    const previous = statusOnly.at(-1);
    if (origin.added?.layer === "rejected" && char.visible) {
      const rejection = p.rejectionOf(origin.added.command);
      if (!rejection) continue;
      if (previous?.kind === "rejectedWrite" && previous.after === last && previous.rejection === rejection) previous.text += char.text;
      else statusOnly.push({ kind: "rejectedWrite", key: `rejected:${rejection.id}:${key}`, after: last, text: char.text, rejection });
    } else if (origin.added === undefined && origin.removed?.layer === "pending") {
      if (previous?.kind === "removing" && previous.after === last) previous.text += char.text;
      else statusOnly.push({ kind: "removing", key: `removing:${key}`, after: last, text: char.text });
    }
  }
  return { chars: status, statusOnly };
};

export const EditStatus = { of };
