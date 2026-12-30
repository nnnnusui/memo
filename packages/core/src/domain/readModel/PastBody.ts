import { Loaded } from "@/shared/core/es/runtime/Aggregate";
import type { Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import { aggregates } from "../aggregates";
import { Placement } from "../editing/Placement";
import type { TextChunkState } from "../editing/TextChunk";
import type { DocumentId, PieceId } from "../id";
import { Blocks, type Block, type DocumentState } from "../model/Document";
import type { LinkState } from "../model/Link";
import type { LinksEverOf } from "./History";

type PieceTexts = Readonly<Record<string, string>>;

/**
 * `chunks` and `links`, those whose text source is in a text chunk of the body, miss those that the reader may not
 * read. `pieces` has the text that shows.
 */
export type PastBody = {
  blocks: readonly Block[];
  chunks: Readonly<Record<string, TextChunkState>>;
  pieces: PieceTexts;
  links: readonly LinkState[];
};

/** `state` is missing when the stream had not begun. */
export type PastState = { state?: unknown; pieces: PieceTexts };

/** `undefined` when the reader may not read `target`. */
export type ReadPast = (target: Target, at: number) => Promise<PastState | undefined>;

/**
 * `events` are all those of the stream of `target`. The last one of the time ends it, rather than the first later one,
 * as the times of a stream may go back a little.
 */
const stateOf = (p: {
  target: Target;
  events: readonly StoredEvent[];
  at: number;
  textOf: (piece: PieceId) => string | undefined;
}): PastState => {
  const end = p.events.reduce((last, { metadata }, index) => (metadata.timestamp <= p.at ? index + 1 : last), 0);
  const { state } = Loaded.fold(aggregates[p.target.kind], Loaded.empty, p.events.slice(0, end));
  if (state === undefined) return { pieces: {} };
  if (p.target.kind !== "textChunk") return { state, pieces: {} };
  const pieces = Placement.visibleSpans((state as TextChunkState).placement).flatMap(({ piece }) => {
    const text = p.textOf(piece);
    return text === undefined ? [] : [[piece, text] as const];
  });
  return { state, pieces: Object.fromEntries(pieces) };
};

/** `undefined` when the reader may not read the document. */
const read = async (p: { document: DocumentId; at: number; read: ReadPast; linksEverOf: LinksEverOf }): Promise<PastBody | undefined> => {
  const document = await p.read({ kind: "document", id: p.document }, p.at);
  if (!document) return undefined;
  const blocks = (document.state as DocumentState | undefined)?.blocks ?? [];
  const chunks = Blocks.chunksOf(blocks);
  const readLinks = async (): Promise<LinkState[]> => {
    const ids = new Set((await Promise.all(chunks.map(p.linksEverOf))).flat());
    const links = await Promise.all([...ids].map((id) => p.read({ kind: "link", id }, p.at)));
    return links.flatMap((past) => {
      const link = past?.state as LinkState | undefined;
      return link && !link.deleted ? [link] : [];
    });
  };
  const [texts, links] = await Promise.all([
    Promise.all(chunks.map(async (id) => ({ id, past: await p.read({ kind: "textChunk", id }, p.at) }))),
    readLinks(),
  ]);
  const known = texts.flatMap(({ id, past }) => (past?.state === undefined ? [] : [{ id, state: past.state as TextChunkState, pieces: past.pieces }]));
  return {
    blocks,
    chunks: Object.fromEntries(known.map(({ id, state }) => [id, state])),
    pieces: Object.assign({}, ...known.map(({ pieces }) => pieces)) as PieceTexts,
    links,
  };
};

export const PastBody = { stateOf, read };
