import { describe, expect, it } from "vitest";

import { PieceId } from "@/core/domain/id";
import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import { Piece, type CharRef } from "@/core/domain/model/Piece";
import { Placement } from "@/core/domain/editing/Placement";
import type { Layer } from "@/shared/core/app/client/Replica";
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

const state = (placement: Placement) => ({ id: "s", document: "d", placement }) as unknown as TextChunkState;
const rejection = (kind: string): RejectedEdit => {
  const command = Command.create(kind, {});
  return { id: command.metadata.id, command, error: { kind: "forbidden" } };
};

/** The status of the layers `placements`, each after the one before, the first confirmed and the rest of `kinds`. */
const statusOf = (placements: Placement[], sources: Layer["source"][], rejections: RejectedEdit[] = []) => {
  const layers: Layer[] = placements.map((placement, index) => ({ state: state(placement), source: sources[index] }));
  const view = [...layers].reverse().find((layer) => layer.source?.layer !== "rejected")!.state as TextChunkState;
  return EditStatus.of({
    layers,
    chars: VisibleText.of(view.placement, pieceText),
    pieceText,
    rejectionOf: (id) => rejections.find((it) => it.id === id),
  });
};

describe("EditStatus", () => {
  it("finds nothing when the server confirmed everything", () => {
    expect(statusOf([confirmed], [undefined])).toEqual({ chars: [undefined, undefined, undefined], statusOnly: [] });
  });

  it("marks pending writes and shows pending removals in place", () => {
    const written = unwrap(Placement.insertAfter(confirmed, at(p, 0), [Piece.span({ id: q, text: "XY" })]));
    const predicted = unwrap(Placement.remove(written, at(p, 1), at(p, 1)));
    // a X Y (b) c
    const status = statusOf([confirmed, predicted], [undefined, { layer: "pending", command: "c1" }]);
    expect(status.chars).toEqual([undefined, { kind: "pending" }, { kind: "pending" }, undefined]);
    expect(status.statusOnly).toEqual([{ kind: "removing", key: "removing:p:1", after: 2, text: "b" }]);
  });

  it("shows a rejected write where every layer places it, after the last visible character before it", () => {
    const write = rejection("writeText");
    const removed = unwrap(Placement.remove(confirmed, at(p, 1), at(p, 1)));
    const rejected = unwrap(Placement.insertAfter(removed, at(p, 1), [Piece.span({ id: q, text: "XY" })]));
    const status = statusOf(
      [confirmed, removed, rejected],
      [undefined, { layer: "pending", command: "c1" }, { layer: "rejected", command: write.id }],
      [write],
    );
    // a (b) X Y c: the write after the removed "b" goes after "a"
    expect(status.statusOnly).toEqual([
      { kind: "removing", key: "removing:p:1", after: 0, text: "b" },
      { kind: "rejectedWrite", key: `rejected:${write.id}:q:0`, after: 0, text: "XY", rejection: write },
    ]);
  });

  it("marks the text a rejected removal named with the rejection", () => {
    const removal = rejection("removeRange");
    const rejected = unwrap(Placement.remove(confirmed, at(p, 0), at(p, 1)));
    const status = statusOf([confirmed, rejected], [undefined, { layer: "rejected", command: removal.id }], [removal]);
    const marked = { kind: "rejected", rejection: removal };
    expect(status.chars).toEqual([marked, marked, undefined]);
    expect(status.statusOnly).toEqual([]);
  });
});
