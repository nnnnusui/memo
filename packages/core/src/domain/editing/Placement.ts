import type { TextChunkId } from "../id";
import type { CharRef, Span } from "../model/Piece";

/**
 * Removed and moved-out ranges stay as tombstones, so that a command that refers to one of their characters still finds
 * it: an insert after a removed character keeps its position, and one after a moved-out character learns where the
 * character went.
 */
export type EntryState
  = | { kind: "visible" }
    | { kind: "removed" }
    | { kind: "movedOut"; to: TextChunkId };

export type PlacementEntry = {
  span: Span;
  state: EntryState;
};

/** Every character appears at most once. */
export type Placement = readonly PlacementEntry[];

export type PlacementError
  = | { kind: "charNotFound"; char: CharRef }
    | { kind: "charMovedOut"; char: CharRef; to: TextChunkId }
    | { kind: "invalidRange"; from: CharRef; to: CharRef }
    | { kind: "targetInsideRange"; after: CharRef }
    | { kind: "alreadyPlaced"; span: Span };

export type PlacementResult = { ok: true; placement: Placement } | { ok: false; error: PlacementError };

type Located = { index: number; entry: PlacementEntry };

const visible: EntryState = { kind: "visible" };

const sameState = (a: EntryState, b: EntryState): boolean =>
  a.kind === b.kind && (a.kind !== "movedOut" || (b.kind === "movedOut" && a.to === b.to));

const contains = (span: Span, char: CharRef): boolean =>
  span.piece === char.piece && span.start <= char.offset && char.offset < span.end;

const overlaps = (a: Span, b: Span): boolean => a.piece === b.piece && a.start < b.end && b.start < a.end;

const locate = (placement: Placement, char: CharRef): Located | undefined => {
  const index = placement.findIndex((entry) => contains(entry.span, char));
  const entry = placement[index];
  return entry ? { index, entry } : undefined;
};

const locateUsable = (
  placement: Placement,
  char: CharRef,
): { ok: true; located: Located } | { ok: false; error: PlacementError } => {
  const located = locate(placement, char);
  if (!located) return { ok: false, error: { kind: "charNotFound", char } };
  const { state } = located.entry;
  if (state.kind === "movedOut") return { ok: false, error: { kind: "charMovedOut", char, to: state.to } };
  return { ok: true, located };
};

/** Splits the entry at `index` of the placement, so that an entry boundary falls at `offset` of its piece. */
const splitAt = (placement: Placement, index: number, offset: number): Placement => {
  const entry = placement[index];
  if (!entry || offset <= entry.span.start || entry.span.end <= offset) return placement;
  const left: PlacementEntry = { ...entry, span: { ...entry.span, end: offset } };
  const right: PlacementEntry = { ...entry, span: { ...entry.span, start: offset } };
  return [...placement.slice(0, index), left, right, ...placement.slice(index + 1)];
};

/** The index of the boundary right after `char`, whose entry is split if needed. `null` is the start of the text. */
const boundaryAfter = (
  placement: Placement,
  char: CharRef | null,
): { ok: true; placement: Placement; index: number } | { ok: false; error: PlacementError } => {
  if (char === null) return { ok: true, placement, index: 0 };
  const found = locateUsable(placement, char);
  if (!found.ok) return found;
  const split = splitAt(placement, found.located.index, char.offset + 1);
  return { ok: true, placement: split, index: found.located.index + 1 };
};

/** `from` and `to` are inclusive, and the index range is `[start, end)`. */
const rangeIndices = (
  placement: Placement,
  from: CharRef,
  to: CharRef,
): { ok: true; placement: Placement; start: number; end: number } | { ok: false; error: PlacementError } => {
  const fromFound = locateUsable(placement, from);
  if (!fromFound.ok) return fromFound;
  const toFound = locateUsable(placement, to);
  if (!toFound.ok) return toFound;
  const fromIndex = fromFound.located.index;
  const toIndex = toFound.located.index;
  if (toIndex < fromIndex || (toIndex === fromIndex && to.offset < from.offset)) {
    return { ok: false, error: { kind: "invalidRange", from, to } };
  }
  // Split after `to` first: it is at or after `from`, so the index of `from` does not move.
  const afterTo = splitAt(placement, toIndex, to.offset + 1);
  const beforeFrom = splitAt(afterTo, fromIndex, from.offset);
  const shift = beforeFrom.length - afterTo.length;
  return { ok: true, placement: beforeFrom, start: fromIndex + shift, end: toIndex + shift + 1 };
};

const normalize = (placement: Placement): Placement => {
  const merged: PlacementEntry[] = [];
  for (const entry of placement) {
    const last = merged.at(-1);
    if (
      last
      && last.span.piece === entry.span.piece
      && last.span.end === entry.span.start
      && sameState(last.state, entry.state)
    ) {
      merged[merged.length - 1] = { ...last, span: { ...last.span, end: entry.span.end } };
    } else {
      merged.push(entry);
    }
  }
  return merged;
};

/** At the start when `after` is `null`. A later insert after the same character goes before an earlier one. */
const insertAfter = (placement: Placement, after: CharRef | null, spans: readonly Span[]): PlacementResult => {
  for (const span of spans) {
    if (placement.some((entry) => overlaps(entry.span, span))) {
      return { ok: false, error: { kind: "alreadyPlaced", span } };
    }
  }
  const boundary = boundaryAfter(placement, after);
  if (!boundary.ok) return boundary;
  const inserted = spans.filter((span) => span.start < span.end).map((span) => ({ span, state: visible }));
  const next = [...boundary.placement.slice(0, boundary.index), ...inserted, ...boundary.placement.slice(boundary.index)];
  return { ok: true, placement: normalize(next) };
};

/** Tombstones move too. */
const move = (placement: Placement, from: CharRef, to: CharRef, after: CharRef | null): PlacementResult => {
  const range = rangeIndices(placement, from, to);
  if (!range.ok) return range;
  const block = range.placement.slice(range.start, range.end);
  if (after !== null && block.some((entry) => contains(entry.span, after))) {
    return { ok: false, error: { kind: "targetInsideRange", after } };
  }
  const rest = [...range.placement.slice(0, range.start), ...range.placement.slice(range.end)];
  const boundary = boundaryAfter(rest, after);
  if (!boundary.ok) return boundary;
  const next = [...boundary.placement.slice(0, boundary.index), ...block, ...boundary.placement.slice(boundary.index)];
  return { ok: true, placement: normalize(next) };
};

const visibleSpansIn = (
  placement: Placement,
  from: CharRef,
  to: CharRef,
): { ok: true; spans: Span[] } | { ok: false; error: PlacementError } => {
  const range = rangeIndices(placement, from, to);
  if (!range.ok) return range;
  const spans = range.placement
    .slice(range.start, range.end)
    .filter((entry) => entry.state.kind === "visible")
    .map((entry) => entry.span);
  return { ok: true, spans };
};

/** Characters of `spans` that are not in placement are ignored, so this never fails. */
const setState = (placement: Placement, spans: readonly Span[], state: EntryState): Placement => {
  let next: Placement = placement;
  for (const span of spans) {
    const parts: PlacementEntry[] = [];
    for (const entry of next) {
      if (!overlaps(entry.span, span)) {
        parts.push(entry);
        continue;
      }
      const start = Math.max(entry.span.start, span.start);
      const end = Math.min(entry.span.end, span.end);
      if (entry.span.start < start) parts.push({ ...entry, span: { ...entry.span, end: start } });
      parts.push({ span: { ...entry.span, start, end }, state });
      if (end < entry.span.end) parts.push({ ...entry, span: { ...entry.span, start: end } });
    }
    next = parts;
  }
  return normalize(next);
};

/** The parts of `spans` that are in `state`, in the order of the text. */
const spansIn = (state: EntryState["kind"]) => (placement: Placement, spans: readonly Span[]): Span[] =>
  placement.filter((entry) => entry.state.kind === state).flatMap((entry) =>
    spans.filter((span) => overlaps(entry.span, span)).map((span) => (
      { piece: span.piece, start: Math.max(entry.span.start, span.start), end: Math.min(entry.span.end, span.end) })));

const removedSpansIn = spansIn("removed");
const shownSpansIn = spansIn("visible");

/** Of `spans`, only the removed parts. */
const restore = (placement: Placement, spans: readonly Span[]): Placement =>
  setState(placement, removedSpansIn(placement, spans), visible);

/** Of `spans`, only the visible parts. */
const remove = (placement: Placement, spans: readonly Span[]): Placement =>
  setState(placement, shownSpansIn(placement, spans), { kind: "removed" });

/** Why a command cannot refer to every character of `spans`, if it cannot. */
const checkSpans = (placement: Placement, spans: readonly Span[]): PlacementError | undefined => {
  for (const { piece, start, end } of spans) {
    for (let offset = start; offset < end;) {
      const found = locateUsable(placement, { piece, offset });
      if (!found.ok) return found.error;
      offset = found.located.entry.span.end;
    }
  }
  return undefined;
};

const visibleSpans = (placement: Placement): Span[] =>
  placement.filter((entry) => entry.state.kind === "visible").map((entry) => entry.span);

/**
 * The first and the last visible character from `from` to `to`, whether or not these are visible themselves.
 * `undefined` when none is, or when the placement does not hold both ends, in this order.
 * @example
 *   // "Kyoto", of which the last "o" was removed
 *   Placement.visibleEndsIn(placement, at(kyoto, 0), at(kyoto, 4)); // { start: at(kyoto, 0), end: at(kyoto, 3) }
 */
const visibleEndsIn = (placement: Placement, from: CharRef, to: CharRef): { start: CharRef; end: CharRef } | undefined => {
  const [first, last] = [locateUsable(placement, from), locateUsable(placement, to)];
  if (!first.ok || !last.ok) return undefined;
  const [{ index, entry }, { index: lastIndex, entry: lastEntry }] = [first.located, last.located];
  if (index === lastIndex && to.offset < from.offset) return undefined;
  const shown = placement.slice(index, lastIndex + 1).filter(({ state }) => state.kind === "visible");
  const [start, end] = [shown[0], shown.at(-1)];
  return start && end && {
    start: start === entry ? from : { piece: start.span.piece, offset: start.span.start },
    end: end === lastEntry ? to : { piece: end.span.piece, offset: end.span.end - 1 },
  };
};

/**
 * Whichever of `chars` comes last among the removed characters between `after` and the next visible one. `null` is the
 * start of the text.
 */
const lastRemovedAfter = (placement: Placement, after: CharRef | null, chars: readonly CharRef[]): CharRef | undefined => {
  const boundary = boundaryAfter(placement, after);
  if (!boundary.ok) return undefined;
  const following = boundary.placement.slice(boundary.index);
  const next = following.findIndex(({ state }) => state.kind === "visible");
  return (next === -1 ? following : following.slice(0, next))
    .filter(({ state }) => state.kind === "removed")
    .flatMap(({ span }) => chars.filter((char) => contains(span, char)).sort((a, b) => a.offset - b.offset))
    .at(-1);
};

const isVisible = (placement: Placement, char: CharRef): boolean => locate(placement, char)?.entry.state.kind === "visible";

/** A malformed history must not hang `trail`. */
const maxTrail = 32;

/**
 * `chunks` are those that the moved-out tombstones of `char` lead through, from `chunk` on. `holder` is the last one
 * when it places the character, shown or removed, and is left out while a chunk on the way is unknown to `placementOf`,
 * so that a reader that loads `chunks` and asks again finds it.
 * @example
 *   // "ES" was selected in `a`, then moved to `b`
 *   Placement.trail(a, at(es, 0), placementOf); // { chunks: [a, b], holder: b }
 */
const trail = (
  chunk: TextChunkId,
  char: CharRef,
  placementOf: (chunk: TextChunkId) => Placement | undefined,
): { chunks: TextChunkId[]; holder?: TextChunkId } => {
  const chunks = [chunk];
  for (let current = chunk; chunks.length <= maxTrail; ) {
    const placement = placementOf(current);
    if (placement === undefined) return { chunks };
    const state = locate(placement, char)?.entry.state;
    if (state === undefined) return { chunks };
    if (state.kind !== "movedOut") return { chunks, holder: current };
    current = state.to;
    chunks.push(current);
  }
  return { chunks };
};

/** Why a command cannot refer to `char`, if it cannot. */
const check = (placement: Placement, char: CharRef | null): PlacementError | undefined => {
  if (char === null) return undefined;
  const found = locateUsable(placement, char);
  return found.ok ? undefined : found.error;
};

export const Placement = {
  empty: [] as Placement,
  insertAfter,
  remove,
  move,
  setState,
  restore,
  removedSpansIn,
  shownSpansIn,
  check,
  checkSpans,
  isVisible,
  lastRemovedAfter,
  trail,
  visibleEndsIn,
  visibleSpans,
  visibleSpansIn,
};
