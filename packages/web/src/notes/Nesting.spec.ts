import { describe, expect, it } from "vitest";

import { BlockId, Details, ReferentId, TextChunkId, type DocumentId } from "@/core/domain/id";
import type { Block } from "@/core/domain/model/Document";
import { streamOf, type Target } from "@/shared/core/es/runtime/Command";

import type { Step } from "./Annotate";
import { Nesting, type BlockAt } from "./Nesting";

type Tree = readonly (string | Tree)[];

/** A body written as nested arrays: a string is a text, and an array is a section. */
const bodyOf = (tree: Tree) => {
  const bodies = new Map<DocumentId, Block[]>();
  const names = new Map<TextChunkId, string>();
  const places = new Map<string, BlockAt>();
  const build = (own: Tree, document: DocumentId, section: BlockAt | undefined) => {
    bodies.set(document, own.map((each): Block => {
      const at: BlockAt = { document, block: BlockId.generate(), section };
      if (typeof each === "string") {
        const chunk = TextChunkId.generate();
        names.set(chunk, each);
        places.set(each, at);
        return { id: at.block, kind: "text", chunk };
      }
      const referent = ReferentId.generate();
      build(each, Details.of(referent), at);
      return { id: at.block, kind: "embed", referent };
    }));
  };
  const root = Details.of(ReferentId.generate());
  build(tree, root, undefined);
  const views = {
    view: (target: Target) => {
      const stream = streamOf(target);
      const found = [...bodies].find(([id]) => streamOf({ kind: "document", id }) === stream);
      return found && { id: found[0], blocks: found[1] };
    },
    pieceText: () => undefined,
  };
  const read = (document: DocumentId): Tree => (bodies.get(document) ?? []).map((block) =>
    (block.kind === "text" ? names.get(block.chunk) ?? "_" : read(Details.of(block.referent))));
  const apply = (steps: readonly Step[]) => {
    for (const { target, kind, payload } of steps) {
      const id = target.id as DocumentId;
      const { block, after } = payload as { block: Block | BlockId; after: BlockId | null };
      if (target.kind !== "document") continue;
      const blocks = bodies.get(id) ?? [];
      if (kind === "addBlock") {
        const index = after === null ? 0 : blocks.findIndex((each) => each.id === after) + 1;
        bodies.set(id, [...blocks.slice(0, index), block as Block, ...blocks.slice(index)]);
      } else if (kind === "removeBlock") bodies.set(id, blocks.filter((each) => each.id !== block));
    }
    return read(root);
  };
  return { views, at: (name: string) => places.get(name)!, apply };
};

/** Of moving `_`. */
const moved = (move: "deeper" | "shallower" | "leave", tree: Tree) => {
  const { views, at, apply } = bodyOf(tree);
  const found = Nesting[move](views, at("_"));
  return found && apply(found.steps);
};

describe("Nesting", () => {
  it("goes out by way of a new section beside each section, and the same way back", () => {
    const places: Tree[] = [
      ["a", ["b", ["c", "_"]], "z"],
      ["a", ["b", ["c"], ["_"]], "z"],
      ["a", ["b", ["c"], "_"], "z"],
      ["a", ["b", ["c"]], ["_"], "z"],
      ["a", ["b", ["c"]], "_", "z"],
    ];
    for (const [index, place] of places.entries()) {
      expect(moved("shallower", place)).toEqual(places[index + 1]);
      if (index > 0) expect(moved("deeper", place)).toEqual(places[index - 1]);
    }
  });

  it("goes in no further than one level below what comes before it", () => {
    expect(moved("deeper", ["a", "_"])).toEqual(["a", ["_"]]);
    expect(moved("deeper", ["a", ["_"]])).toBeUndefined();
    expect(moved("deeper", [["_", "b"]])).toBeUndefined();
  });

  it("does not go out from before other blocks of its section, whose order it would change", () => {
    expect(moved("shallower", [["a", "_", "b"]])).toBeUndefined();
    expect(moved("shallower", [["_", "b"]])).toBeUndefined();
  });

  it("leaves its section at once", () => {
    expect(moved("leave", [["a", ["b", "_"]]])).toEqual([["a", ["b"], "_"]]);
  });

  it("removes the sections that are left without a block, but not the last block's outermost body", () => {
    const removed = (tree: Tree) => {
      const { views, at, apply } = bodyOf(tree);
      return apply(Nesting.remove(views, at("_")));
    };
    expect(removed(["a", ["b", "_"]])).toEqual(["a", ["b"]]);
    expect(removed(["a", [["_"]]])).toEqual(["a"]);
    expect(removed(["_"])).toEqual([]);
  });
});
