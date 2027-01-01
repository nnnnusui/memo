import { describe, expect, it } from "vitest";

import { Placement } from "@/core/domain/editing/Placement";
import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import { Details, LinkId, PieceId, ReferentId, WorkspaceId } from "@/core/domain/id";

import { Annotate, type Step } from "./Annotate";
import { Prediction } from "./Prediction";
import type { Views } from "./Referents";

const nothing: Views = { view: () => undefined, pieceText: () => undefined };
const memo = Annotate.newMemo(WorkspaceId.generate(), { text: "abcd" });
const present = Prediction.of(nothing, memo.steps).views;
const target = { kind: "textChunk", id: memo.chunk };
const textIn = (views: Views) => Placement.visibleSpans((views.view(target) as TextChunkState).placement)
  .map(({ piece, start, end }) => views.pieceText(piece)!.slice(start, end)).join("");
const piece = { id: PieceId.generate(), text: "XY" };
const write: Step = { target, kind: "writeText", payload: { piece, after: null } };
const removal: Step = { target, kind: "removeRange", payload: { spans: [{ piece: piece.id, start: 0, end: 1 }] } };
const kindsOf = (steps: readonly Step[] | undefined) => steps?.map((step) => `${step.target.kind}.${step.kind}`);

describe("Prediction", () => {
  it("has each step on what the ones before it leave, and changes nothing of the present", () => {
    const { steps, views } = Prediction.of(present, [write, removal]);
    expect(steps).toEqual([write, removal]);
    expect([textIn(views), textIn(present)]).toEqual(["Yabcd", "abcd"]);
  });

  it("leaves out what is refused, and what changes nothing", () => {
    const unknown: Step = { target: { kind: "link", id: LinkId.generate() }, kind: "delete", payload: {} };
    expect(Prediction.of(present, [unknown, removal, write, removal, removal]).steps).toEqual([write, removal]);
  });

  it("takes the steps back the last first, and that back again", () => {
    const { views, reverting } = Prediction.of(present, [write, removal]);
    const undone = Prediction.of(views, reverting!);
    expect(kindsOf(undone.steps)).toEqual(["textChunk.restoreRange", "textChunk.removeRange"]);
    expect(textIn(undone.views)).toBe("abcd");
    expect(textIn(Prediction.of(undone.views, undone.reverting!).views)).toBe("Yabcd");
  });

  it("takes back what the steps created by its beginning alone", () => {
    const span = { chunk: memo.chunk, start: { piece: piece.id, offset: 0 }, end: { piece: piece.id, offset: 1 }, text: "XY" };
    const written = Prediction.of(present, [write]).views;
    expect(kindsOf(Prediction.of(written, Annotate.comment(span, memo.document, "!")).reverting)).toEqual(["link.delete", "referent.delete"]);
    expect(kindsOf(Prediction.of(present, Annotate.newSection(memo.document, null).steps).reverting)).toEqual(["document.removeBlock"]);
    expect(kindsOf(Prediction.of(present, Annotate.newTextBlock(memo.document, null).steps).reverting)).toEqual(["document.removeBlock"]);
  });

  it("tells that a memo and a promotion cannot be taken back", () => {
    expect(Prediction.of(nothing, memo.steps).reverting).toBeUndefined();
    const workspace = WorkspaceId.generate();
    const comment = Annotate.referentWithDetails("comment", "a", { kind: "document", id: Details.of(ReferentId.generate()) });
    const { views } = Prediction.of(nothing, comment.steps);
    expect(Prediction.of(views, [Annotate.promote(comment.referent, workspace)]).reverting).toBeUndefined();
  });
});
