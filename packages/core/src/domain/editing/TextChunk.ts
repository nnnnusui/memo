import { DomainEntity } from "@/shared/core/es/DomainEntity";

import type { DocumentId, MoveId, TextChunkId } from "../id";
import { Piece, type CharRef, type Span } from "../model/Piece";
import { Placement, type PlacementError, type PlacementResult } from "./Placement";
import type { StyleRef } from "../model/Vocabulary";

/** The kind of one line, such as a list item: a style, such as the system's `list`. */
export type LineStyle = { style: StyleRef };

/** The key of a character in `lineStyles`: its piece and offset. */
export const charKey = (char: CharRef): string => `${char.piece}:${char.offset}`;

/**
 * The state of a text chunk: its placement, never text, and the kinds of its lines, each by the character that ends
 * the line, its line break, as `charKey` names it, so typing anywhere in the line keeps it. Piece text is carried by
 * `textWritten` events and read through a piece index, so the state stays small however long the text is; as the
 * state holds no text, which character a client styles is not checked to be a line break, and one that is not styles
 * no line.
 *
 * `document` is the chunk's membership, set once at creation; where in the document the chunk is shown is the
 * document's `blocks`, which is the order, so moving a chunk within its document changes the document alone.
 */
export type TextChunkState = {
  id: TextChunkId;
  document: DocumentId;
  placement: Placement;
  lineStyles: Readonly<Record<string, LineStyle>>;
};

/** Why a command on a text chunk is refused. `notVisible`: a line is styled by a visible character only. */
export type TextChunkError = PlacementError | { kind: "emptyText" } | { kind: "notVisible" } | { kind: "notStyled" };

/** Applies a placement change that `handle` has already validated, so it cannot fail here. */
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
type RangePayload = { from: CharRef; to: CharRef };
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

/** Whether the key `key`, as `charKey` names a character, is of a character in `spans`. */
const inSpans = (spans: readonly Span[], key: string): boolean => {
  const at = key.lastIndexOf(":");
  const piece = key.slice(0, at);
  const offset = Number(key.slice(at + 1));
  return spans.some((span) => span.piece === piece && span.start <= offset && offset < span.end);
};

/** The entries of `lineStyles` whose characters are in `spans`, or, with `keep`, those whose are not. */
const stylesIn = (lineStyles: Readonly<Record<string, LineStyle>>, spans: readonly Span[], keep = false) =>
  Object.fromEntries(Object.entries(lineStyles).filter(([key]) => inSpans(spans, key) !== keep));
type CompleteMoveOutPayload = { moveId: MoveId; spans: Span[]; target: TextChunkId };

const Present = DomainEntity.on<TextChunkState>()(({ apply }) => ({
  textWritten: apply<WritePayload>(({ state, event }) =>
    applied(state, Placement.insertAfter(state.placement, event.payload.after, [Piece.span(event.payload.piece)]))),
  rangeRemoved: apply<RangePayload>(({ state, event }) =>
    applied(state, Placement.remove(state.placement, event.payload.from, event.payload.to))),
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
  /** Writes a new piece right after `after`, or at the start when it is `null`. */
  writeText: define.handle<WritePayload, ["textWritten"]>()<TextChunkError>(({ state, command }) => {
    if (Piece.length(command.payload.piece.text) === 0) return { ok: false, error: { kind: "emptyText" } };
    const result = Placement.insertAfter(state.placement, command.payload.after, [Piece.span(command.payload.piece)]);
    if (!result.ok) return result;
    return { ok: true, events: [{ kind: "textWritten", payload: command.payload }] };
  }),

  /** Removes the visible characters from `from` to `to`, both inclusive. */
  removeRange: define.handle<RangePayload, ["rangeRemoved"]>()<TextChunkError>(({ state, command }) => {
    const result = Placement.remove(state.placement, command.payload.from, command.payload.to);
    if (!result.ok) return result;
    return { ok: true, events: [{ kind: "rangeRemoved", payload: command.payload }] };
  }),

  /** Moves the characters from `from` to `to` within this text chunk. */
  moveRange: define.handle<MovePayload, ["rangeMoved"]>()<TextChunkError>(({ state, command }) => {
    const { from, to, after } = command.payload;
    const result = Placement.move(state.placement, from, to, after);
    if (!result.ok) return result;
    return { ok: true, events: [{ kind: "rangeMoved", payload: command.payload }] };
  }),

  /**
   * Starts moving the visible characters from `from` to `to` to another text chunk. The cross-chunk move process
   * reacts to the event: it places the range in the target, then completes the move here.
   */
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

  /** Places spans that are moving in from another text chunk. */
  placeRange: define.handle<PlaceRangePayload, ["rangePlaced"]>()<TextChunkError>(({ state, command }) => {
    const result = Placement.insertAfter(state.placement, command.payload.after, command.payload.spans);
    if (!result.ok) return result;
    return { ok: true, events: [{ kind: "rangePlaced", payload: command.payload }] };
  }),

  /** Gives the line that `at`, its line break, ends the kind `style`, in place of any it had. */
  styleLine: define.handle<LinePayload, ["lineStyled"]>()<TextChunkError>(({ state, command }) => {
    if (!Placement.isVisible(state.placement, command.payload.at)) return { ok: false, error: { kind: "notVisible" } };
    return { ok: true, events: [{ kind: "lineStyled", payload: command.payload }] };
  }),

  /** Takes the kind off the line that `at` ends. */
  unstyleLine: define.handle<{ at: CharRef }, ["lineUnstyled"]>()<TextChunkError>(({ state, command }) => {
    if (!(charKey(command.payload.at) in state.lineStyles)) return { ok: false, error: { kind: "notStyled" } };
    return { ok: true, events: [{ kind: "lineUnstyled", payload: command.payload }] };
  }),

  /** Leaves tombstones that forward to the target text chunk, once the spans are placed there. */
  completeMoveOut: define.handle<CompleteMoveOutPayload, ["rangeMovedOut"]>()<TextChunkError>(({ command }) => ({
    ok: true,
    events: [{ kind: "rangeMovedOut", payload: command.payload }],
  })),
}));

/** The text chunk aggregate: the placement of one text chunk's text. */
export const TextChunk = DomainEntity.combine({
  parts: { absent: Absent, present: Present },
  getKind: (state) => (state === undefined ? "absent" : "present"),
});
