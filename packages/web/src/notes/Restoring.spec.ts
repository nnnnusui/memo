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
const cut = Placement.remove(written, [span(1, 3)]);

const textBlock = () => ({ id: BlockId.generate(), kind: "text", chunk: TextChunkId.generate() }) satisfies Block;
const present = (blocks: readonly Block[], others: readonly (readonly [Target, unknown])[] = []) => {
  const states = new Map(others.map(([target, state]) => [streamOf(target), state]));
  states.set(`document:${document}`, { id: document, blocks });
  return { view: (target: Target) => states.get(streamOf(target)), pieceText: () => piece.text };
};
const textOf = (block: { chunk: TextChunkId }, placement: Placement) => [{ kind: "textChunk", id: block.chunk }, { document, placement }] as const;

describe("restoring from the present", () => {
  it("restores a text while a part of it is removed, and not once its block is gone", () => {
    const own = textBlock();
    const removed = { document, chunk: own.chunk, spans: [span(0, 2)] };
    expect(Restoring.text(present([own], [textOf(own, cut)]), removed))
      .toEqual([{ target: { kind: "textChunk", id: own.chunk }, kind: "restoreRange", payload: { spans: [span(0, 2)] } }]);
    expect(Restoring.text(present([own], [textOf(own, written)]), removed)).toEqual([]);
    expect(Restoring.text(present([], [textOf(own, cut)]), removed)).toEqual([]);
  });

  it("puts a block with the text it held after the nearest one before it that is there", () => {
    const [own, first, gone, last] = [textBlock(), textBlock(), textBlock(), textBlock()];
    const removed = { document, block: own, held: cut, previous: [first.id, gone.id] };
    const empty = Placement.remove(cut, [span(0, 4)]);
    const views = present([first, last], [textOf(own, empty)]);
    expect(Restoring.block(views, removed)).toEqual([
      { target: { kind: "textChunk", id: own.chunk }, kind: "restoreRange", payload: { spans: [span(0, 1), span(3, 4)] } },
      { target: { kind: "document", id: document }, kind: "restoreBlock", payload: { block: own, previous: [first.id, gone.id] } },
    ]);
    expect(Restoring.block(present([last], [textOf(own, written)]), removed).map(({ kind }) => kind)).toEqual(["restoreBlock"]);
    expect(Restoring.block(present([own], [textOf(own, empty)]), removed)).toEqual([]);
    expect(Restoring.block(present([first]), removed)).toEqual([]);
  });

  it("restores the embed of a section, which brings the section back", () => {
    const own: Block = { id: BlockId.generate(), kind: "embed", referent: ReferentId.generate() };
    const restoring = (blocks: readonly Block[]) =>
      Restoring.block(present(blocks), { document, block: own, held: undefined, previous: [] }).map(({ kind }) => kind);
    expect(restoring([])).toEqual(["restoreBlock"]);
    expect(restoring([own])).toEqual([]);
  });

  it("offers nothing for what moved to another document", () => {
    const own = textBlock();
    const elsewhere = { document: DocumentId.generate(), placement: written };
    expect(Restoring.block(present([], [[{ kind: "textChunk", id: own.chunk }, elsewhere]]), { document, block: own, held: written, previous: [] })).toEqual([]);
    const embed = { id: BlockId.generate(), kind: "embed", referent: ReferentId.generate() } satisfies Block;
    const restoring = (parent: DocumentId) => Restoring.block(
      present([], [[{ kind: "referent", id: embed.referent }, { kind: "section", parent: { kind: "document", id: parent } }]]),
      { document, block: embed, held: undefined, previous: [] },
    );
    expect(restoring(document)).toHaveLength(1);
    expect(restoring(DocumentId.generate())).toEqual([]);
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
