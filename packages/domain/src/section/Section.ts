import { DomainEntity } from "@/shared/core/es/DomainEntity";

import type { DocumentId, MoveId, SectionId } from "../id";
import { Piece, type CharRef, type Span } from "../text/Piece";
import { Placement, type PlacementError, type PlacementResult } from "../text/Placement";

/**
 * The state of a section: only its placement, never text. Piece text is carried by `textWritten` events and read
 * through a piece index, so the state stays small however long the text is.
 */
export type SectionState = {
  id: SectionId;
  document: DocumentId;
  placement: Placement;
};

export type SectionError = PlacementError | { kind: "emptyText" };

/** Applies a placement change that `handle` has already validated, so it cannot fail here. */
const applied = (state: SectionState, result: PlacementResult): SectionState => {
  if (!result.ok) throw new Error(`Inconsistent event for section ${state.id}: ${result.error.kind}`);
  return { ...state, placement: result.placement };
};

const Absent = DomainEntity.on<undefined>()(({ apply }) => ({
  created: apply<{ id: SectionId; document: DocumentId }, SectionState>(({ event }) => ({
    id: event.payload.id,
    document: event.payload.document,
    placement: Placement.empty,
  })),
}))((define) => ({
  create: define.handle<{ id: SectionId; document: DocumentId }, ["created"]>()(({ command }) => ({
    ok: true,
    events: [{ kind: "created", payload: command.payload }],
  })),
}));

type WritePayload = { piece: Piece; after: CharRef | null };
type RangePayload = { from: CharRef; to: CharRef };
type MovePayload = { from: CharRef; to: CharRef; after: CharRef | null };
type BeginMoveOutPayload = { moveId: MoveId; from: CharRef; to: CharRef; target: SectionId; after: CharRef | null };
type MoveOutBegunPayload = {
  moveId: MoveId;
  spans: Span[];
  source: SectionId;
  target: SectionId;
  after: CharRef | null;
};
type PlaceRangePayload = { moveId: MoveId; spans: Span[]; after: CharRef | null };
type CompleteMoveOutPayload = { moveId: MoveId; spans: Span[]; target: SectionId };

const Present = DomainEntity.on<SectionState>()(({ apply }) => ({
  textWritten: apply<WritePayload>(({ state, event }) =>
    applied(state, Placement.insertAfter(state.placement, event.payload.after, [Piece.span(event.payload.piece)]))),
  rangeRemoved: apply<RangePayload>(({ state, event }) =>
    applied(state, Placement.remove(state.placement, event.payload.from, event.payload.to))),
  rangeMoved: apply<MovePayload>(({ state, event }) =>
    applied(state, Placement.move(state.placement, event.payload.from, event.payload.to, event.payload.after))),
  // A record that starts a cross-section move; the source text stays until `rangeMovedOut`.
  moveOutBegun: apply<MoveOutBegunPayload>(({ state }) => state),
  rangePlaced: apply<PlaceRangePayload>(({ state, event }) =>
    applied(state, Placement.insertAfter(state.placement, event.payload.after, event.payload.spans))),
  rangeMovedOut: apply<CompleteMoveOutPayload>(({ state, event }) => ({
    ...state,
    placement: Placement.setState(state.placement, event.payload.spans, { kind: "movedOut", to: event.payload.target }),
  })),
}))((define) => ({
  /** Writes a new piece right after `after`, or at the start when it is `null`. */
  writeText: define.handle<WritePayload, ["textWritten"]>()<SectionError>(({ state, command }) => {
    if (Piece.length(command.payload.piece.text) === 0) return { ok: false, error: { kind: "emptyText" } };
    const result = Placement.insertAfter(state.placement, command.payload.after, [Piece.span(command.payload.piece)]);
    if (!result.ok) return result;
    return { ok: true, events: [{ kind: "textWritten", payload: command.payload }] };
  }),

  /** Removes the visible characters from `from` to `to`, both inclusive. */
  removeRange: define.handle<RangePayload, ["rangeRemoved"]>()<SectionError>(({ state, command }) => {
    const result = Placement.remove(state.placement, command.payload.from, command.payload.to);
    if (!result.ok) return result;
    return { ok: true, events: [{ kind: "rangeRemoved", payload: command.payload }] };
  }),

  /** Moves the characters from `from` to `to` within this section. */
  moveRange: define.handle<MovePayload, ["rangeMoved"]>()<SectionError>(({ state, command }) => {
    const { from, to, after } = command.payload;
    const result = Placement.move(state.placement, from, to, after);
    if (!result.ok) return result;
    return { ok: true, events: [{ kind: "rangeMoved", payload: command.payload }] };
  }),

  /**
   * Starts moving the visible characters from `from` to `to` to another section. The cross-section move process
   * reacts to the event: it places the range in the target, then completes the move here.
   */
  beginMoveOut: define.handle<BeginMoveOutPayload, ["moveOutBegun"]>()<SectionError>(({ state, command }) => {
    const { moveId, from, to, target, after } = command.payload;
    const result = Placement.visibleSpansIn(state.placement, from, to);
    if (!result.ok) return result;
    return {
      ok: true,
      events: [{ kind: "moveOutBegun", payload: { moveId, spans: result.spans, source: state.id, target, after } }],
    };
  }),

  /** Places spans that are moving in from another section. */
  placeRange: define.handle<PlaceRangePayload, ["rangePlaced"]>()<SectionError>(({ state, command }) => {
    const result = Placement.insertAfter(state.placement, command.payload.after, command.payload.spans);
    if (!result.ok) return result;
    return { ok: true, events: [{ kind: "rangePlaced", payload: command.payload }] };
  }),

  /** Leaves tombstones that forward to the target section, once the spans are placed there. */
  completeMoveOut: define.handle<CompleteMoveOutPayload, ["rangeMovedOut"]>()<SectionError>(({ command }) => ({
    ok: true,
    events: [{ kind: "rangeMovedOut", payload: command.payload }],
  })),
}));

/** The section aggregate: the placement of one section's text. */
export const Section = DomainEntity.combine({
  parts: { absent: Absent, present: Present },
  getKind: (state) => (state === undefined ? "absent" : "present"),
});
