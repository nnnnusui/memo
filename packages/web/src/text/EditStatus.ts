import type { PieceId } from "@/core/domain/id";
import { charKey, type TextChunkState } from "@/core/domain/editing/TextChunk";
import { Layers } from "@/shared/core/app/client/Layers";
import type { Layer } from "@/shared/core/app/client/Replica";
import type { AnyCommand } from "@/shared/core/es/runtime/Command";

import { PlacedText } from "./PlacedText";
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

const pending: CharStatus = { kind: "pending" };

const visibleKeys = (state: unknown): string[] => PlacedText.visibleKeys((state as TextChunkState).placement);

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
  // The confirmed layer alone has no edits to tell of.
  if (!top || p.layers.length === 1) return { chars: p.chars.map(() => undefined), statusOnly: [] };
  const parts = Layers.partsOf(p.layers, visibleKeys);
  const indexOf = new Map(p.chars.map((char, index) => [charKey(char.ref), index]));
  const status: (CharStatus | undefined)[] = p.chars.map(() => undefined);
  const statusOnly: StatusOnly[] = [];

  let last = -1;
  for (const char of PlacedText.charsOf(top.placement, p.pieceText)) {
    const key = charKey(char.ref);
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
