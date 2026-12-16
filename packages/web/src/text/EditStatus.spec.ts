import { describe, expect, it } from "vitest";

import { PieceId } from "@/core/domain/id";
import { Piece, type CharRef } from "@/core/domain/text/Piece";
import { Placement } from "@/core/domain/text/Placement";
import { Command } from "@/shared/core/es/runtime/Command";

import { EditStatus, type RejectedEdit } from "./EditStatus";
import { VisibleText } from "./VisibleText";

const p = PieceId.from("p");
const q = PieceId.from("q");
const pieces = new Map<PieceId, string>([[p, "abc"], [q, "XY"]]);
const pieceText = (id: PieceId) => pieces.get(id);
const at = (piece: PieceId, offset: number): CharRef => ({ piece, offset });

const unwrap = (result: ReturnType<typeof Placement.insertAfter>): Placement => {
  if (!result.ok) throw new Error(result.error.kind);
  return result.placement;
};

/** "abc", as the server confirmed it. */
const confirmed = unwrap(Placement.insertAfter(Placement.empty, null, [Piece.span({ id: p, text: "abc" })]));

const statusOf = (predicted: Placement, rejected: readonly RejectedEdit[] = []) =>
  EditStatus.of({ predicted, confirmed, chars: VisibleText.of(predicted, pieceText), pieceText, rejected });

const rejection = (kind: string, payload: unknown): RejectedEdit => {
  const command = Command.create(kind, payload);
  return { id: command.metadata.id, command, error: { kind: "forbidden" } };
};

describe("EditStatus", () => {
  it("finds nothing when the prediction is what the server confirmed", () => {
    expect(statusOf(confirmed)).toEqual({ chars: [undefined, undefined, undefined], statusOnly: [] });
  });

  it("marks pending writes and shows pending removals in place", () => {
    const written = unwrap(Placement.insertAfter(confirmed, at(p, 0), [Piece.span({ id: q, text: "XY" })]));
    const predicted = unwrap(Placement.remove(written, at(p, 1), at(p, 1)));
    // a X Y (b) c
    const status = statusOf(predicted);
    expect(status.chars).toEqual([undefined, "pending", "pending", undefined]);
    expect(status.statusOnly).toEqual([{ kind: "removing", key: "removing:p:1", after: 2, text: "b" }]);
  });

  it("places a rejected write after the character it names, or after the last visible one before it", () => {
    const predicted = unwrap(Placement.remove(confirmed, at(p, 1), at(p, 1)));
    const afterA = rejection("writeText", { piece: { id: q, text: "XY" }, after: at(p, 0) });
    const afterB = rejection("writeText", { piece: { id: q, text: "Z" }, after: at(p, 1) });
    const atStart = rejection("writeText", { piece: { id: q, text: "0" }, after: null });
    const status = statusOf(predicted, [afterA, afterB, atStart]);
    expect(status.statusOnly.map((it) => [it.kind, it.after])).toEqual([
      ["removing", 0],
      ["rejectedWrite", 0],
      ["rejectedWrite", 0],
      ["rejectedWrite", -1],
    ]);
  });

  it("marks the text a rejected removal named, with its means after it", () => {
    const removal = rejection("removeRange", { from: at(p, 0), to: at(p, 1) });
    const status = statusOf(confirmed, [removal]);
    expect(status.chars).toEqual(["rejected", "rejected", undefined]);
    expect(status.statusOnly).toEqual([{ kind: "rejectedRemoval", key: `rejected:${removal.id}`, after: 1, rejection: removal }]);
  });
});
