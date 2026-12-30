import { describe, expect, it } from "vitest";

import { Placement, type PlacementResult } from "@/core/domain/editing/Placement";
import { BlockId, DocumentId, LinkId, PieceId, ReferentId, TextChunkId } from "@/core/domain/id";
import type { Block } from "@/core/domain/model/Document";
import { LinkKind } from "@/core/domain/model/Vocabulary";
import { streamOf, type Target } from "@/shared/core/es/runtime/Command";

import { Restoring } from "./Restoring";

const document = DocumentId.generate();
const piece = { id: PieceId.generate(), text: "abcd" };
const at = (offset: number) => ({ piece: piece.id, offset });
const span = (start: number, end: number) => ({ piece: piece.id, start, end });
const done = (result: PlacementResult): Placement => {
  if (!result.ok) throw new Error(result.error.kind);
  return result.placement;
};
const written = done(Placement.insertAfter(Placement.empty, null, [span(0, 4)]));
const cut = done(Placement.remove(written, at(1), at(2)));

const textBlock = () => ({ id: BlockId.generate(), kind: "text", chunk: TextChunkId.generate() }) satisfies Block;
const present = (blocks: readonly Block[], others: readonly (readonly [Target, unknown])[] = []) => {
  const states = new Map(others.map(([target, state]) => [streamOf(target), state]));
  states.set(`document:${document}`, { id: document, blocks });
  return { view: (target: Target) => states.get(streamOf(target)), pieceText: () => piece.text };
};
const textOf = (block: { chunk: TextChunkId }, placement: Placement) => [{ kind: "textChunk", id: block.chunk }, { placement }] as const;

describe("restoring from the present", () => {
  it("sends only the part of a text that is still removed, and nothing once its block is gone", () => {
    const own = textBlock();
    const removed = { document, chunk: own.chunk, spans: [span(0, 2)] };
    expect(Restoring.text(present([own], [textOf(own, cut)]), removed))
      .toEqual([{ target: { kind: "textChunk", id: own.chunk }, kind: "restoreRange", payload: { spans: [span(1, 2)] } }]);
    expect(Restoring.text(present([own], [textOf(own, written)]), removed)).toEqual([]);
    expect(Restoring.text(present([], [textOf(own, cut)]), removed)).toEqual([]);
  });

  it("puts a block with the text it held after the nearest one before it that is there", () => {
    const [own, first, gone, last] = [textBlock(), textBlock(), textBlock(), textBlock()];
    const removed = { document, block: own, held: cut, previous: [first.id, gone.id] };
    const empty = done(Placement.remove(cut, at(0), at(3)));
    const views = present([first, last], [textOf(own, empty)]);
    expect(Restoring.block(views, removed)).toEqual([
      { target: { kind: "textChunk", id: own.chunk }, kind: "restoreRange", payload: { spans: [span(0, 1), span(3, 4)] } },
      { target: { kind: "document", id: document }, kind: "addBlock", payload: { block: own, after: first.id } },
    ]);
    expect(Restoring.block(present([last], [textOf(own, written)]), removed).map(({ payload }) => payload)).toEqual([{ block: own, after: null }]);
    expect(Restoring.block(present([own], [textOf(own, empty)]), removed)).toEqual([]);
    expect(Restoring.block(present([first]), removed)).toEqual([]);
  });

  it("restores a deleted section before its embed, and only embeds one that is there", () => {
    const own: Block = { id: BlockId.generate(), kind: "embed", referent: ReferentId.generate() };
    const kindsOf = (deleted: boolean) => {
      const views = present([], [[{ kind: "referent", id: own.referent }, { deleted }]]);
      return Restoring.block(views, { document, block: own, held: undefined, previous: [] }).map(({ kind }) => kind);
    };
    expect(kindsOf(true)).toEqual(["restore", "addBlock"]);
    expect(kindsOf(false)).toEqual(["addBlock"]);
  });

  it("restores an annotation while it is deleted and its text shows", () => {
    const own = textBlock();
    const link = {
      id: LinkId.generate(), kind: LinkKind.refersTo, deleted: true,
      source: { kind: "text", chunk: own.chunk, start: at(0), end: at(1) } as const,
      target: { kind: "referent", id: ReferentId.generate() } as const,
    };
    const stepsOf = (deleted: boolean, placement: Placement) => {
      const views = present([own], [textOf(own, placement), [{ kind: "link", id: link.id }, { ...link, deleted }]]);
      return Restoring.annotation(views, { document, chunk: own.chunk, link });
    };
    expect(stepsOf(true, written)).toEqual([{ target: { kind: "link", id: link.id }, kind: "restore", payload: {} }]);
    expect(stepsOf(false, written)).toEqual([]);
    expect(stepsOf(true, cut)).toEqual([]);
  });
});
