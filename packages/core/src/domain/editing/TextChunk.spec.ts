import { describe, expect, it } from "vitest";

import type { AnyAggregate } from "@/shared/core/es/runtime/Aggregate";
import { Command } from "@/shared/core/es/runtime/Command";

import { DocumentId, PieceId, TextChunkId } from "../id";
import type { Piece, Span } from "../model/Piece";
import { StyleRef } from "../model/Vocabulary";
import { doStep } from "../revertFixture";
import { Placement } from "./Placement";
import { TextChunk, type TextChunkState } from "./TextChunk";

const chunk = TextChunk as unknown as AnyAggregate;
const [hello, xy] = [{ id: PieceId.generate(), text: "Hello" }, { id: PieceId.generate(), text: "XY" }];
const at = (piece: Piece, offset: number) => ({ piece: piece.id, offset });
const span = (piece: Piece, start: number, end: number): Span => ({ piece: piece.id, start, end });
const write = (piece: Piece, after: ReturnType<typeof at> | null) => ({ kind: "writeText", payload: { piece, after } });
const remove = (...spans: Span[]) => ({ kind: "removeRange", payload: { spans } });
const style = StyleRef.system("quote");

const empty = doStep(chunk, undefined, [{ kind: "create", payload: { id: TextChunkId.generate(), document: DocumentId.generate() } }]).state;
const written = doStep(chunk, empty, [write(hello, null)]).state;
const shown = (state: unknown) => Placement.visibleSpans((state as TextChunkState).placement);
/** What was written in between and removed splits a span, so the characters are compared. */
const looks = (state: unknown) => ({
  chars: shown(state).flatMap(({ piece, start, end }) => Array.from({ length: end - start }, (_, index) => `${piece}:${start + index}`)),
  lineStyles: (state as TextChunkState).lineStyles,
});
const handled = (state: unknown, { kind, payload }: { kind: string; payload: unknown }) => chunk.handle(state, Command.create(kind, payload));

describe("TextChunk", () => {
  it("takes every change back, and the taking back too", () => {
    const styled = doStep(chunk, written, [{ kind: "styleLine", payload: { at: at(hello, 4), style } }]).state;
    const cut = doStep(chunk, written, [remove(span(hello, 1, 3))]).state;
    for (const [before, step] of [
      [written, write(xy, at(hello, 1))],
      [written, remove(span(hello, 1, 3))],
      [cut, { kind: "restoreRange", payload: { spans: [span(hello, 0, 2)] } }],
      [written, { kind: "styleLine", payload: { at: at(hello, 4), style } }],
      [styled, { kind: "styleLine", payload: { at: at(hello, 4), style: StyleRef.system("list") } }],
      [styled, { kind: "unstyleLine", payload: { at: at(hello, 4) } }],
    ] as const) {
      const done = doStep(chunk, before, [step]);
      const undone = doStep(chunk, done.state, done.undo);
      expect(looks(done.state)).not.toEqual(looks(before));
      expect(looks(undone.state)).toEqual(looks(before));
      expect(doStep(chunk, undone.state, undone.undo).state).toEqual(done.state);
    }
  });

  it("removes only the characters it is told, and not those that came between them", () => {
    const between = doStep(chunk, written, [write(xy, at(hello, 1))]).state;
    const removed = doStep(chunk, between, [remove(span(hello, 0, 5))]);
    expect(shown(removed.state)).toEqual([span(xy, 0, 2)]);
    expect(shown(doStep(chunk, removed.state, removed.undo).state)).toEqual(shown(between));
  });

  it("gives no event for what is removed already, and takes back only what it removed itself", () => {
    const cut = doStep(chunk, written, [remove(span(hello, 1, 3))]).state;
    expect(handled(cut, remove(span(hello, 1, 3)))).toEqual({ ok: true, events: [] });
    const rest = doStep(chunk, cut, [remove(span(hello, 0, 5))]);
    expect(shown(doStep(chunk, rest.state, rest.undo).state)).toEqual(shown(cut));
  });

  it("refuses to remove a character that it does not have, or that moved out", () => {
    expect(handled(written, remove(span(hello, 3, 7)))).toEqual({ ok: false, error: { kind: "charNotFound", char: at(hello, 5) } });
    const target = TextChunkId.generate();
    const state = written as TextChunkState;
    const moved = { ...state, placement: Placement.setState(state.placement, [span(hello, 2, 3)], { kind: "movedOut", to: target }) };
    expect(handled(moved, remove(span(hello, 0, 5)))).toEqual({ ok: false, error: { kind: "charMovedOut", char: at(hello, 2), to: target } });
  });

  it("refuses to take back a style that was changed since", () => {
    const styled = doStep(chunk, written, [{ kind: "styleLine", payload: { at: at(hello, 4), style } }]);
    const since = doStep(chunk, styled.state, [{ kind: "styleLine", payload: { at: at(hello, 4), style: StyleRef.system("list") } }]).state;
    expect(handled(since, styled.undo[0]!)).toEqual({ ok: false, error: { kind: "changedSince" } });
  });
});
