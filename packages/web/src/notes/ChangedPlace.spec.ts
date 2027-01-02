import { describe, expect, it } from "vitest";

import { PieceId, WorkspaceId } from "@/core/domain/id";

import { Annotate, type Step } from "./Annotate";
import { ChangedPlace } from "./ChangedPlace";
import { Prediction } from "./Prediction";
import type { Views } from "./Referents";

const { document, chunk, steps } = Annotate.newMemo(WorkspaceId.generate(), { title: "T", text: "a" });
const piece = { id: PieceId.generate(), text: "bcd" };
const target = { kind: "textChunk", id: chunk };
const write: Step = { target, kind: "writeText", payload: { piece, after: null } };
const present = Prediction.of({ view: () => undefined, pieceText: () => undefined }, [...steps, write]).views;
const placeOf = (views: Views, asked: readonly Step[]) => {
  const after = Prediction.of(views, asked);
  return { place: ChangedPlace.of(views, after.views, asked), ...after };
};

describe("ChangedPlace", () => {
  it("is where a text was removed, and after one that came back", () => {
    const removal: Step = { target, kind: "removeRange", payload: { spans: [{ piece: piece.id, start: 1, end: 3 }] } };
    const { place, views, reverting } = placeOf(present, [removal]);
    expect(place).toEqual({ kind: "text", chunk, offset: 1 });
    expect(placeOf(views, reverting!).place).toEqual({ kind: "text", chunk, offset: 3 });
  });

  it("is a block that came, and the one before a block that went", () => {
    const [heading] = (present.view({ kind: "document", id: document }) as { blocks: { id: string; chunk: string }[] }).blocks;
    const { embed, steps: adding } = Annotate.newSection(document, heading!.id as never);
    const added = placeOf(present, adding);
    const { place, views, reverting } = placeOf(added.views, added.reverting!);
    expect(place).toEqual({ kind: "text", chunk: heading!.chunk, offset: undefined });
    expect(placeOf(views, reverting!).place).toEqual({ kind: "block", block: embed });
  });

  it("is after the text of an annotation, and nowhere for a relation", () => {
    const at = (offset: number) => ({ piece: piece.id, offset });
    const workspace = WorkspaceId.generate();
    const annotating = Annotate.toNewTopic({ chunk, start: at(0), end: at(1), text: "bc" }, workspace);
    const { views, reverting } = placeOf(present, annotating);
    expect(placeOf(views, reverting!).place).toEqual({ kind: "text", chunk, offset: 2 });
    const cut = placeOf(present, [{ target, kind: "removeRange", payload: { spans: [{ piece: piece.id, start: 1, end: 2 }] } }]);
    expect(placeOf(cut.views, annotating.slice(-1)).place).toEqual({ kind: "text", chunk, offset: 1 });
    const marking = Annotate.markAsRelation(annotating[0]!.target.id as never);
    expect(placeOf(views, [marking]).place).toBeUndefined();
  });
});
