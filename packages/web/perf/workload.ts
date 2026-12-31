import { PieceId, WorkspaceId, type DocumentId, type ReferentId, type TextChunkId } from "@/core/domain/id";
import type { CharRef, Piece } from "@/core/domain/model/Piece";
import { ReferentKind } from "@/core/domain/model/Vocabulary";
import { Annotate, type SelectedSpan, type Step } from "@/web/notes/Annotate";

/** From 0 up to 1, the same sequence for the same `seed`. */
export type Random = () => number;

export const randomFrom = (seed: number): Random => {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
};

const pick = <T>(random: Random, list: readonly T[]): T => list[Math.floor(random() * list.length)]!;

/** Two different ones. */
const pickPair = <T>(random: Random, list: readonly T[]): [T, T] => {
  const first = Math.floor(random() * list.length);
  return [list[first]!, list[(first + 1 + Math.floor(random() * (list.length - 1))) % list.length]!];
};

/** The chains may run at once, and the steps of each one after another. */
export type Chains = readonly (readonly Step[])[];

const sentence = "状態を変えたイベントの列から現在の状態を組み立てる。";

/** `length` characters with a line break after about every fourth sentence. */
export const textOf = (length: number): string => {
  const paragraph = `${sentence.repeat(4)}\n`;
  return paragraph.repeat(Math.ceil(length / paragraph.length)).slice(0, length);
};

export const newWorkspace = () => {
  const workspace = WorkspaceId.generate();
  const step: Step = { target: { kind: "workspace", id: workspace }, kind: "create", payload: { id: workspace, name: "Large" } };
  return { workspace, step };
};

export type Topic = { id: ReferentId; chunk: TextChunkId; piece: Piece };

/** Each with details of about 40 characters. */
export const topicsOf = (workspace: WorkspaceId, count: number, from = 0): { topics: Topic[]; chains: Chains } => {
  const parent = { kind: "workspace", id: workspace } as const;
  const made = Array.from({ length: count }, (_, index) => {
    const created = Annotate.referentWithDetails(ReferentKind.topic, `用語 ${from + index}`, parent);
    const piece: Piece = { id: PieceId.generate(), text: `用語 ${from + index} の説明。${sentence}` };
    const write: Step = { target: { kind: "textChunk", id: created.chunk }, kind: "writeText", payload: { piece, after: null } };
    return { topic: { id: created.referent, chunk: created.chunk, piece }, steps: [...created.steps, write] };
  });
  return { topics: made.map(({ topic }) => topic), chains: made.map(({ steps }) => steps) };
};

/**
 * `edges` between random topics, by one of `relations` new relations, each with an inverse and all but the first
 * narrower than another. With `mentions`, as many spans of the details of random topics that mention another.
 */
export const entangle = (p: {
  random: Random; workspace: WorkspaceId; topics: readonly Topic[]; relations: number; edges: number; mentions: number;
}): { relations: ReferentId[]; before: Chains; chains: Chains } => {
  const { random, topics } = p;
  const words = Array.from({ length: p.relations * 2 }, (_, index) => Annotate.newRelation(`関係 ${index}`, p.workspace));
  const [forward, backward] = [words.slice(0, p.relations), words.slice(p.relations)];
  const properties = forward.flatMap(({ relation }, index) => [
    Annotate.defineInverse(relation, backward[index]!.relation),
    ...(index === 0 ? [] : [Annotate.defineBroader(relation, forward[Math.floor(random() * index)]!.relation)]),
  ]);
  const edges = Array.from({ length: p.edges }, () => {
    const [subject, object] = pickPair(random, topics);
    return Annotate.relate(subject.id, pick(random, forward).relation, object.id);
  });
  const mentions = Array.from({ length: p.mentions }, () => {
    const [{ chunk, piece }, mentioned] = pickPair(random, topics);
    return Annotate.toExisting(spanOf(chunk, piece, 0, 1), mentioned.id);
  });
  return {
    relations: words.map(({ relation }) => relation),
    before: words.map(({ steps }) => steps),
    chains: [...[...properties, ...edges].map((step) => [step]), ...mentions],
  };
};

export const spanOf = (chunk: TextChunkId, piece: Piece, start: number, end: number): SelectedSpan => ({
  chunk, start: { piece: piece.id, offset: start }, end: { piece: piece.id, offset: end }, text: piece.text.slice(start, end + 1),
});

/** A memo with a title and one text block, still empty. */
export const newMemo = (workspace: WorkspaceId): { memo: ReferentId; document: DocumentId; chunk: TextChunkId; steps: Step[] } =>
  Annotate.newMemo(workspace, { title: "大きなメモ" });

/** `count` sections at the start of `document`, each with a heading and a text of about 100 characters. */
export const sectionsOf = (document: DocumentId, count: number): Step[] =>
  Array.from({ length: count }, (_, index) => {
    const { heading, chunk, steps } = Annotate.newSection(document, null, true);
    const write = (to: TextChunkId, text: string): Step => ({
      target: { kind: "textChunk", id: to }, kind: "writeText", payload: { piece: { id: PieceId.generate(), text }, after: null },
    });
    return [...steps, ...(heading ? [write(heading, `節 ${index}`)] : []), write(chunk, textOf(100))];
  }).flat();

const removedLength = 2;

/**
 * A text of `length` characters written in `commits`, each after a random character of those before, every fourth of
 * them followed by the removal of the first characters of its own text. So the ranges of the placement grow with the
 * commits, as in a text that is edited all over.
 */
export const writing = (p: { random: Random; chunk: TextChunkId; commits: number; length: number }): { pieces: Piece[]; steps: Step[] } => {
  const target = { kind: "textChunk", id: p.chunk };
  const each = Math.max(8, Math.round(p.length / p.commits));
  const pieces: Piece[] = [];
  const steps: Step[] = [];
  for (let index = 0; index < p.commits; index++) {
    const before = pieces.length === 0 ? undefined : pick(p.random, pieces);
    const after: CharRef | null = before ? { piece: before.id, offset: Math.floor(p.random() * each) } : null;
    const piece: Piece = { id: PieceId.generate(), text: textOf(each) };
    pieces.push(piece);
    steps.push({ target, kind: "writeText", payload: { piece, after } });
    if (index % 4 === 3) {
      const range = { from: { piece: piece.id, offset: 0 }, to: { piece: piece.id, offset: removedLength - 1 } };
      steps.push({ target, kind: "removeRange", payload: range });
    }
  }
  return { pieces, steps };
};

/** `count` annotations of short spans that are not removed, spread over `pieces`, each to a random topic. */
export const annotating = (p: {
  random: Random; chunk: TextChunkId; pieces: readonly Piece[]; topics: readonly Topic[]; count: number;
}): Chains => Array.from({ length: p.count }, (_, index) => {
  const piece = p.pieces[index % p.pieces.length]!;
  const room = piece.text.length - removedLength - 3;
  const start = removedLength + Math.floor(p.random() * Math.max(1, room));
  return Annotate.toExisting(spanOf(p.chunk, piece, start, start + 2), pick(p.random, p.topics).id);
});

/**
 * What an AI agent does to a memo in one go, `rounds` times: it writes a paragraph into the text, removes a part of
 * another, adds a block with a text of its own, and annotates that with a new topic.
 */
export const agentRewrite = (p: {
  random: Random; workspace: WorkspaceId; document: DocumentId; chunk: TextChunkId; pieces: readonly Piece[]; rounds: number;
}): Step[] => {
  const target = { kind: "textChunk", id: p.chunk };
  return Array.from({ length: p.rounds }, (_, round) => {
    const near = pick(p.random, p.pieces);
    const removed = p.pieces[round % p.pieces.length]!;
    const inserted: Piece = { id: PieceId.generate(), text: textOf(60) };
    const block = Annotate.newTextBlock(p.document, null);
    const written: Piece = { id: PieceId.generate(), text: textOf(120) };
    return [
      { target, kind: "writeText", payload: { piece: inserted, after: { piece: near.id, offset: 3 } } },
      {
        target, kind: "removeRange",
        payload: { from: { piece: removed.id, offset: 4 }, to: { piece: removed.id, offset: 4 } },
      },
      ...block.steps,
      { target: { kind: "textChunk", id: block.chunk }, kind: "writeText", payload: { piece: written, after: null } },
      ...Annotate.toNewTopic({ ...spanOf(block.chunk, written, 0, 3), text: `新しい用語 ${round}` }, p.workspace),
    ];
  }).flat();
};
