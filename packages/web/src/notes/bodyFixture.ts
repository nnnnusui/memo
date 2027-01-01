import { BlockId, Details, ReferentId, TextChunkId, type DocumentId } from "@/core/domain/id";
import type { Block, DocumentState } from "@/core/domain/model/Document";
import { StyleRef } from "@/core/domain/model/Vocabulary";
import { streamOf, type Target } from "@/shared/core/es/runtime/Command";

import type { BlockAt } from "./Nesting";
import type { Views } from "./Referents";

/** A body written as nested arrays: a string is a text, a heading when it starts with `#`, and an array is a section. */
export type Tree = readonly (string | Tree)[];

/**
 * `at` finds a text by its name, and a section by that of its first text with `section`. `read` gives the body back,
 * with `_` for a text that was not in it.
 */
export const bodyOf = (tree: Tree) => {
  const states = new Map<string, DocumentState>();
  const names = new Map<TextChunkId, string>();
  const places = new Map<string, BlockAt>();
  const build = (own: Tree, document: DocumentId, section: BlockAt | undefined) => {
    const blocks = own.map((each): Block => {
      const at: BlockAt = { document, block: BlockId.generate(), section };
      if (typeof each === "string") {
        const chunk = TextChunkId.generate();
        names.set(chunk, each);
        places.set(each, at);
        return { id: at.block, kind: "text", chunk, ...(each.startsWith("#") ? { style: StyleRef.system("heading") } : {}) };
      }
      const referent = ReferentId.generate();
      build(each, Details.of(referent), at);
      return { id: at.block, kind: "embed", referent };
    });
    states.set(streamOf({ kind: "document", id: document }), { id: document, blocks });
  };
  const root = Details.of(ReferentId.generate());
  build(tree, root, undefined);
  const views: Views = { view: (target: Target) => states.get(streamOf(target)), pieceText: () => undefined };
  const readIn = (from: Views, document: DocumentId): Tree =>
    ((from.view({ kind: "document", id: document }) as DocumentState | undefined)?.blocks ?? []).map((block) =>
      (block.kind === "text" ? names.get(block.chunk) ?? "_" : readIn(from, Details.of(block.referent))));
  return {
    views,
    at: (name: string) => places.get(name)!,
    sectionOf: (name: string) => places.get(name)!.section!,
    read: (from: Views) => readIn(from, root),
  };
};
