import { DomainEntity } from "@/shared/core/es/DomainEntity";

import type { DocumentId, MoveId, TextChunkId } from "../id";
import { Piece, type CharRef, type Span } from "../model/Piece";
import { Placement, type PlacementError, type PlacementResult } from "./Placement";
import { StyleRef } from "../model/Vocabulary";

export type LineStyle = { style: StyleRef };

export const charKey = (char: CharRef): string => `${char.piece}:${char.offset}`;

/**
 * `lineStyles` are by the character that ends the line, as `charKey` names it. The state holds no text, so that it
 * stays small, and so that character is not checked to be a line break: one that is not styles no line.
 *
 * Where in `document` the chunk is shown is told by the `blocks` of the document alone.
 */
export type TextChunkState = {
  id: TextChunkId;
  document: DocumentId;
  placement: Placement;
  lineStyles: Readonly<Record<string, LineStyle>>;
};

/**
 * `notVisible`: a line is styled by a visible character only. `notRemoved`: there is nothing to restore. `changedSince`:
 * the style is not the `from` that the command names. `notPart`: the chunk does not belong to the document.
 */
export type TextChunkError
  = PlacementError
    | { kind: "emptyText" }
    | { kind: "notVisible" }
    | { kind: "notStyled" }
    | { kind: "notRemoved" }
    | { kind: "changedSince" }
    | { kind: "notPart" };

/** For a change that `handle` has validated, so it cannot fail here. */
const applied = (state: TextChunkState, result: PlacementResult): TextChunkState => {
  if (!result.ok) throw new Error(`Inconsistent event for chunk ${state.id}: ${result.error.kind}`);
  return { ...state, placement: result.placement };
};

const Absent = DomainEntity.on<undefined>()(({ apply }) => ({
  created: apply<{ id: TextChunkId; document: DocumentId }, TextChunkState>(({ event }) => ({
    id: event.payload.id,
    document: event.payload.document,
    placement: Placement.empty,
    lineStyles: {},
  })),
}))((define) => ({
  create: define.handle<{ id: TextChunkId; document: DocumentId }, ["created"]>()(({ command }) => ({
    ok: true,
    events: [{ kind: "created", payload: command.payload }],
  })),
}));

type WritePayload = { piece: Piece; after: CharRef | null };
type SpansPayload = { spans: Span[] };
type MovePayload = { from: CharRef; to: CharRef; after: CharRef | null };
type BeginMoveOutPayload = { moveId: MoveId; from: CharRef; to: CharRef; target: TextChunkId; after: CharRef | null };
type MoveOutBegunPayload = {
  moveId: MoveId;
  spans: Span[];
  source: TextChunkId;
  target: TextChunkId;
  after: CharRef | null;
  lineStyles: Record<string, LineStyle>;
};
type PlaceRangePayload = { moveId: MoveId; spans: Span[]; after: CharRef | null; lineStyles?: Record<string, LineStyle> };
type LinePayload = { at: CharRef; style: StyleRef };
/** With `from`, only while that is the style of the line, `null` for none. */
type StyleLinePayload = LinePayload & { from?: StyleRef | null };
type UnstyleLinePayload = { at: CharRef; from?: StyleRef };

const isStyled = (state: TextChunkState, at: CharRef, from: StyleRef | null | undefined): boolean => {
  const style = state.lineStyles[charKey(at)]?.style;
  return from === undefined || (from && StyleRef.key(from)) === (style ? StyleRef.key(style) : null);
};

const inSpans = (spans: readonly Span[], key: string): boolean => {
  const at = key.lastIndexOf(":");
  const piece = key.slice(0, at);
  const offset = Number(key.slice(at + 1));
  return spans.some((span) => span.piece === piece && span.start <= offset && offset < span.end);
};

/** With `keep`, the entries whose characters are not in `spans`. */
const stylesIn = (lineStyles: Readonly<Record<string, LineStyle>>, spans: readonly Span[], keep = false) =>
  Object.fromEntries(Object.entries(lineStyles).filter(([key]) => inSpans(spans, key) !== keep));
type CompleteMoveOutPayload = { moveId: MoveId; spans: Span[]; target: TextChunkId };

type MoveAsPartPayload = { document: DocumentId; from: DocumentId };

const Present = DomainEntity.on<TextChunkState>()(({ apply }) => ({
  movedAsPart: apply<MoveAsPartPayload>(({ state, event }) => ({ ...state, document: event.payload.document })),
  textWritten: apply<WritePayload>(({ state, event }) =>
    applied(state, Placement.insertAfter(state.placement, event.payload.after, [Piece.span(event.payload.piece)]))),
  rangeRemoved: apply<SpansPayload>(({ state, event }) =>
    ({ ...state, placement: Placement.remove(state.placement, event.payload.spans) })),
  rangeRestored: apply<SpansPayload>(({ state, event }) =>
    ({ ...state, placement: Placement.restore(state.placement, event.payload.spans) })),
  rangeMoved: apply<MovePayload>(({ state, event }) =>
    applied(state, Placement.move(state.placement, event.payload.from, event.payload.to, event.payload.after))),
  // A record that starts a cross-chunk move; the source text stays until `rangeMovedOut`.
  moveOutBegun: apply<MoveOutBegunPayload>(({ state }) => state),
  rangePlaced: apply<PlaceRangePayload>(({ state, event }) => ({
    ...applied(state, Placement.insertAfter(state.placement, event.payload.after, event.payload.spans)),
    lineStyles: { ...state.lineStyles, ...event.payload.lineStyles },
  })),
  // The kinds of the lines moved out go with them, so they are kept by the target alone.
  rangeMovedOut: apply<CompleteMoveOutPayload>(({ state, event }) => ({
    ...state,
    placement: Placement.setState(state.placement, event.payload.spans, { kind: "movedOut", to: event.payload.target }),
    lineStyles: stylesIn(state.lineStyles, event.payload.spans, true),
  })),
  lineStyled: apply<LinePayload>(({ state, event }) => ({
    ...state,
    lineStyles: { ...state.lineStyles, [charKey(event.payload.at)]: { style: event.payload.style } },
  })),
  lineUnstyled: apply<{ at: CharRef }>(({ state, event }) => {
    const { [charKey(event.payload.at)]: _removed, ...lineStyles } = state.lineStyles;
    return { ...state, lineStyles };
  }),
}))((define) => ({
  writeText: define.handle<WritePayload, ["textWritten"]>()<TextChunkError>(({ state, command }) => {
    if (Piece.length(command.payload.piece.text) === 0) return { ok: false, error: { kind: "emptyText" } };
    const result = Placement.insertAfter(state.placement, command.payload.after, [Piece.span(command.payload.piece)]);
    if (!result.ok) return result;
    return { ok: true, events: [{ kind: "textWritten", payload: command.payload }] };
  }),

  /** Characters removed already are passed over, without an event when all are, as others may have removed the same. */
  removeRange: define.handle<SpansPayload, ["rangeRemoved"] | []>()<TextChunkError>(({ state, command }) => {
    const error = Placement.checkSpans(state.placement, command.payload.spans);
    if (error) return { ok: false, error };
    const spans = Placement.shownSpansIn(state.placement, command.payload.spans);
    return { ok: true, events: spans.length === 0 ? [] : [{ kind: "rangeRemoved", payload: { spans } }] };
  }),

  /** Characters that are not removed are passed over, as others may have restored a part. */
  restoreRange: define.handle<SpansPayload, ["rangeRestored"]>()<TextChunkError>(({ state, command }) => {
    const spans = Placement.removedSpansIn(state.placement, command.payload.spans);
    if (spans.length === 0) return { ok: false, error: { kind: "notRemoved" } };
    return { ok: true, events: [{ kind: "rangeRestored", payload: { spans } }] };
  }),

  moveRange: define.handle<MovePayload, ["rangeMoved"]>()<TextChunkError>(({ state, command }) => {
    const { from, to, after } = command.payload;
    const result = Placement.move(state.placement, from, to, after);
    if (!result.ok) return result;
    return { ok: true, events: [{ kind: "rangeMoved", payload: command.payload }] };
  }),

  beginMoveOut: define.handle<BeginMoveOutPayload, ["moveOutBegun"]>()<TextChunkError>(({ state, command }) => {
    const { moveId, from, to, target, after } = command.payload;
    const result = Placement.visibleSpansIn(state.placement, from, to);
    if (!result.ok) return result;
    return {
      ok: true,
      events: [{
        kind: "moveOutBegun",
        payload: { moveId, spans: result.spans, source: state.id, target, after, lineStyles: stylesIn(state.lineStyles, result.spans) },
      }],
    };
  }),

  placeRange: define.handle<PlaceRangePayload, ["rangePlaced"]>()<TextChunkError>(({ state, command }) => {
    const result = Placement.insertAfter(state.placement, command.payload.after, command.payload.spans);
    if (!result.ok) return result;
    return { ok: true, events: [{ kind: "rangePlaced", payload: command.payload }] };
  }),

  /** `at` is the line break that ends the line. */
  styleLine: define.handle<StyleLinePayload, ["lineStyled"]>()<TextChunkError>(({ state, command }) => {
    const { at, style, from } = command.payload;
    if (!Placement.isVisible(state.placement, at)) return { ok: false, error: { kind: "notVisible" } };
    if (!isStyled(state, at, from)) return { ok: false, error: { kind: "changedSince" } };
    return { ok: true, events: [{ kind: "lineStyled", payload: { at, style } }] };
  }),

  unstyleLine: define.handle<UnstyleLinePayload, ["lineUnstyled"]>()<TextChunkError>(({ state, command }) => {
    const { at, from } = command.payload;
    if (!(charKey(at) in state.lineStyles)) return { ok: false, error: { kind: "notStyled" } };
    if (!isStyled(state, at, from)) return { ok: false, error: { kind: "changedSince" } };
    return { ok: true, events: [{ kind: "lineUnstyled", payload: { at } }] };
  }),

  completeMoveOut: define.handle<CompleteMoveOutPayload, ["rangeMovedOut"]>()<TextChunkError>(({ command }) => ({
    ok: true,
    events: [{ kind: "rangeMovedOut", payload: command.payload }],
  })),

  moveAsPartOf: define.handle<MoveAsPartPayload, ["movedAsPart"]>()<TextChunkError>(({ state, command }) =>
    (state.document === command.payload.from
      ? { ok: true, events: [{ kind: "movedAsPart", payload: command.payload }] }
      : { ok: false, error: { kind: "notPart" } })),
}));

const Combined = DomainEntity.combine({
  parts: { absent: Absent, present: Present },
  getKind: (state) => (state === undefined ? "absent" : "present"),
});

export const TextChunk = DomainEntity.revertible(Combined, {
  // One that no block holds shows nowhere.
  created: () => [],
  textWritten: ({ event }) => [{ kind: "removeRange", payload: { spans: [Piece.span(event.payload.piece)] } }],
  rangeRemoved: ({ event }) => [{ kind: "restoreRange", payload: { spans: event.payload.spans } }],
  rangeRestored: ({ event }) => [{ kind: "removeRange", payload: { spans: event.payload.spans } }],
  lineStyled: ({ state, event: { payload: { at, style: from } } }) => {
    const before = state.lineStyles[charKey(at)];
    return [before ? { kind: "styleLine", payload: { at, style: before.style, from } } : { kind: "unstyleLine", payload: { at, from } }];
  },
  lineUnstyled: ({ state, event: { payload: { at } } }) => {
    const before = state.lineStyles[charKey(at)];
    return before ? [{ kind: "styleLine", payload: { at, style: before.style, from: null } }] : [];
  },
  rangeMoved: () => undefined,
  moveOutBegun: () => undefined,
  rangePlaced: () => undefined,
  rangeMovedOut: () => undefined,
  // Goes back with its block, which `MovedBlock` sees to.
  movedAsPart: () => [],
});
