import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import type { BlockId, DocumentId, TextChunkId } from "@/core/domain/id";
import type { Block, DocumentState } from "@/core/domain/model/Document";
import type { LinkState } from "@/core/domain/model/Link";
import { StyleRef } from "@/core/domain/model/Vocabulary";
import { VisibleText } from "@/web/text/VisibleText";

import type { Step } from "./Annotate";
import type { Views } from "./Referents";

/** `offset` is in code points, and that after the last character when it is `undefined`. */
export type ChangedPlace = { kind: "text"; chunk: TextChunkId; offset: number | undefined } | { kind: "block"; block: BlockId };

const charsOf = (views: Views, chunk: TextChunkId) => {
  const state = views.view({ kind: "textChunk", id: chunk }) as TextChunkState | undefined;
  return state ? VisibleText.of(state.placement, views.pieceText) : [];
};

/** After what came, or else where what went was. */
const inText = (before: Views, after: Views, chunk: TextChunkId): ChangedPlace | undefined => {
  const [old, now] = [charsOf(before, chunk), charsOf(after, chunk)];
  const [indexBefore, indexNow] = [VisibleText.indexIn(old), VisibleText.indexIn(now)];
  const came = now.filter(({ ref }) => indexBefore(ref) === -1).at(-1);
  if (came) return { kind: "text", chunk, offset: indexNow(came.ref) + 1 };
  const went = old.findIndex(({ ref }) => indexNow(ref) === -1);
  return went === -1 ? undefined : { kind: "text", chunk, offset: went };
};

const atBlock = (block: Block): ChangedPlace =>
  (block.kind === "text" ? { kind: "text", chunk: block.chunk, offset: undefined } : { kind: "block", block: block.id });

const styleOf = (block: Block) => (block.kind === "text" && block.style ? StyleRef.key(block.style) : undefined);

/** The block that came, or else the one before what went, or the first. */
const inDocument = (before: Views, after: Views, document: DocumentId): ChangedPlace | undefined => {
  const blocksIn = (views: Views) => (views.view({ kind: "document", id: document }) as DocumentState | undefined)?.blocks ?? [];
  const [old, now] = [blocksIn(before), blocksIn(after)];
  const has = (blocks: readonly Block[], { id }: Block) => blocks.some((block) => block.id === id);
  const went = old.findIndex((block) => !has(now, block));
  const styled = now.find((block) => old.some((each) => each.id === block.id && styleOf(each) !== styleOf(block)));
  const block = now.find((each) => !has(old, each)) ?? (went === -1 ? styled : old.slice(0, went).at(-1) ?? now[0]);
  return block && atBlock(block);
};

const ofLink = (after: Views, id: string): ChangedPlace | undefined => {
  const source = (after.view({ kind: "link", id }) as LinkState | undefined)?.source;
  if (source?.kind !== "text") return undefined;
  const at = VisibleText.indexOf(charsOf(after, source.chunk), source.end);
  return at === -1 ? undefined : { kind: "text", chunk: source.chunk, offset: at + 1 };
};

/** Where `steps` changed what a body shows, a block rather than a text in it. `undefined` when they did not. */
const of = (before: Views, after: Views, steps: readonly Step[]): ChangedPlace | undefined => {
  const first = (kind: string, placeOf: (id: string) => ChangedPlace | undefined) =>
    steps.reduce<ChangedPlace | undefined>((found, { target }) => found ?? (target.kind === kind ? placeOf(target.id) : undefined), undefined);
  return first("document", (id) => inDocument(before, after, id as DocumentId))
    ?? first("textChunk", (id) => inText(before, after, id as TextChunkId))
    ?? first("link", (id) => ofLink(after, id));
};

/** The blocks that `steps` had come or go, in the order of the documents that they changed. */
const blocksOf = (before: Views, after: Views, steps: readonly Step[]): BlockId[] =>
  [...new Set(steps.flatMap(({ target }) => (target.kind === "document" ? [target.id as DocumentId] : [])))].flatMap((document) => {
    const [old, now] = [before, after].map((views) =>
      ((views.view({ kind: "document", id: document }) as DocumentState | undefined)?.blocks ?? []).map(({ id }) => id)) as [BlockId[], BlockId[]];
    return [...now.filter((id) => !old.includes(id)), ...old.filter((id) => !now.includes(id))];
  });

export const ChangedPlace = { of, blocksOf };
