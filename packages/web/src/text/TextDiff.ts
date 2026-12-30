import type { Placement } from "@/core/domain/editing/Placement";
import { charKey } from "@/core/domain/editing/TextChunk";
import type { PieceId } from "@/core/domain/id";
import type { CharRef, Span } from "@/core/domain/model/Piece";

import { PlacedText } from "./PlacedText";

export type AddedChar = { kind: "added" };

/** `after` is the index of the visible character that it is shown after, `-1` before the first. `spans` are where `text` is from. */
export type RemovedText = { kind: "removed"; key: string; after: number; text: string; spans: readonly Span[] };

/** Of a character of the text before. `removed` is all that was removed with it. */
export type GoneChar = { kind: "gone"; removed: RemovedText };

export type TextDiff = {
  /** By the index of each visible character; `undefined` for one that is in both texts. */
  chars: readonly (AddedChar | GoneChar | undefined)[];
  /** In the order to show them. */
  statusOnly: readonly RemovedText[];
  /** Whether characters that stayed changed their order. */
  moved: boolean;
};

const added: AddedChar = { kind: "added" };

const withChar = (spans: readonly Span[], { piece, offset }: CharRef): Span[] => {
  const last = spans.at(-1);
  if (last?.piece !== piece || last.end !== offset) return [...spans, { piece, start: offset, end: offset + 1 }];
  return [...spans.slice(0, -1), { ...last, end: offset + 1 }];
};

type Compared = {
  before: Placement | undefined;
  after: Placement | undefined;
  pieceText: (id: PieceId) => string | undefined;
};

/**
 * Characters are the same by their IDs, not by their text. A placement is missing where the text was not in the body.
 * @example
 *   // "ab" became "ac"
 *   TextDiff.of({ before, after, pieceText });
 *   // chars: [undefined, { kind: "added" }]; statusOnly: a "b" after "a"; moved: false
 */
const of = (p: Compared): TextDiff => {
  const oldKeys = PlacedText.visibleKeys(p.before ?? []);
  const old = new Set(oldKeys);
  const chars: (AddedChar | undefined)[] = [];
  const kept: string[] = [];
  const statusOnly: RemovedText[] = [];
  for (const { ref, text, visible } of PlacedText.charsOf(p.after ?? p.before ?? [], p.pieceText)) {
    const key = charKey(ref);
    if (p.after && visible) {
      chars.push(old.has(key) ? undefined : added);
      if (old.has(key)) kept.push(key);
      continue;
    }
    if (!old.has(key)) continue;
    const previous = statusOnly.at(-1);
    if (previous?.after === chars.length - 1) {
      previous.text += text;
      previous.spans = withChar(previous.spans, ref);
    }
    else statusOnly.push({ kind: "removed", key: `removed:${key}`, after: chars.length - 1, text, spans: withChar([], ref) });
  }
  const stayed = new Set(kept);
  return { chars, statusOnly, moved: oldKeys.filter((key) => stayed.has(key)).some((key, index) => key !== kept[index]) };
};

/** As `of` has it, but told on the text before: what is gone since is still there, and what was added is not told. */
const onBefore = (p: Compared): TextDiff => {
  const { statusOnly, moved } = of(p);
  const gone = new Map(statusOnly.flatMap((removed) =>
    removed.spans.flatMap(({ piece, start, end }) =>
      Array.from({ length: end - start }, (_, index) => [charKey({ piece, offset: start + index }), { kind: "gone", removed } as const] as const))));
  const shown = PlacedText.charsOf(p.before ?? [], p.pieceText).filter(({ visible }) => visible);
  return { chars: shown.map(({ ref }) => gone.get(charKey(ref))), statusOnly: [], moved };
};

/** Whether nothing was added, removed or moved. */
const isEmpty = (diff: TextDiff): boolean =>
  !diff.moved && diff.statusOnly.length === 0 && diff.chars.every((char) => char === undefined);

export const TextDiff = { of, onBefore, isEmpty };
