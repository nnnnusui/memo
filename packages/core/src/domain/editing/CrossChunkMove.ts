import type { MoveId, TextChunkId } from "../id";
import type { ProcessCommand, ProcessInput } from "@/shared/core/es/runtime/Process";
import type { CharRef, Span } from "../model/Piece";
import type { LineStyle } from "./TextChunk";

export type MoveState = {
  moveId: MoveId;
  source: TextChunkId;
  target: TextChunkId;
  spans: Span[];
  after: CharRef | null;
  /** The kinds of the moved lines, carried to the target. */
  lineStyles: Record<string, LineStyle>;
  phase: "placing" | "completing" | "done" | "failed";
  error?: unknown;
};

export type MoveStep = { state: MoveState | undefined; commands: ProcessCommand[] };

/** The idempotency keys of the steps of move `moveId`. */
const placeKey = (moveId: MoveId) => `${moveId}/place`;
const completeKey = (moveId: MoveId) => `${moveId}/complete`;

/**
 * The cross-chunk move, as a pure process manager: given its state and an input, it returns the next state and the
 * commands to send. A runner outside the domain sends them and feeds back the results.
 *
 * The text is placed in the target before it is removed from the source, so a failure in between leaves it in both
 * text chunks instead of in neither.
 *
 * ```text
 * source: moveOutBegun ─▶ target: placeRange ─▶ rangePlaced ─▶ source: completeMoveOut ─▶ rangeMovedOut (done)
 *                                     └─ rejected (failed; the source was never changed)
 * ```
 */
const step = (state: MoveState | undefined, input: ProcessInput): MoveStep => {
  if (input.kind === "rejected") {
    if (!state || input.idempotencyKey !== placeKey(state.moveId)) return { state, commands: [] };
    return { state: { ...state, phase: "failed", error: input.error }, commands: [] };
  }

  const { event } = input;
  if (event.kind === "moveOutBegun" && state === undefined) {
    const payload = event.payload as Omit<MoveState, "phase">;
    const next: MoveState = { ...payload, phase: "placing" };
    return {
      state: next,
      commands: [{
        target: { kind: "textChunk", id: next.target },
        idempotencyKey: placeKey(next.moveId),
        kind: "placeRange",
        payload: { moveId: next.moveId, spans: next.spans, after: next.after, lineStyles: next.lineStyles },
      }],
    };
  }
  if (event.kind === "rangePlaced" && state?.phase === "placing") {
    return {
      state: { ...state, phase: "completing" },
      commands: [{
        target: { kind: "textChunk", id: state.source },
        idempotencyKey: completeKey(state.moveId),
        kind: "completeMoveOut",
        payload: { moveId: state.moveId, spans: state.spans, target: state.target },
      }],
    };
  }
  if (event.kind === "rangeMovedOut" && state?.phase === "completing") {
    return { state: { ...state, phase: "done" }, commands: [] };
  }
  return { state, commands: [] };
};

/** The move that `input` belongs to, if any. */
const correlate = (input: ProcessInput): string | undefined => {
  if (input.kind === "rejected") return input.correlationId;
  const payload = input.event.payload as { moveId?: string } | undefined;
  return ["moveOutBegun", "rangePlaced", "rangeMovedOut"].includes(input.event.kind) ? payload?.moveId : undefined;
};

export const CrossChunkMove = { step, correlate };
