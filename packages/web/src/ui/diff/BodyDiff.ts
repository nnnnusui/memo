import { Placement } from "@/core/domain/editing/Placement";
import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import type { BlockId, DocumentId, PieceId, TextChunkId } from "@/core/domain/id";
import type { Block, DocumentState } from "@/core/domain/model/Document";
import type { LinkState } from "@/core/domain/model/Link";
import { StyleRef } from "@/core/domain/model/Vocabulary";
import { BlockDiff, type BlockChange } from "@/core/domain/readModel/BlockDiff";
import type { PastBody } from "@/core/domain/readModel/PastBody";
import { AnnotationDiff } from "@/web/notes/AnnotationDiff";
import type { AnnotationChange, TextMark } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";
import { SameLines } from "@/web/text/SameLines";
import { TextDiff } from "@/web/text/TextDiff";
import { VisibleText, type VisibleChar } from "@/web/text/VisibleText";

/**
 * `previous` are the blocks shown before it. `diff` and `restyled`, whether the style of a line changed, are of its text
 * while the changes are marked. `lines` are those of the present that its lines are the same as, in a comparison.
 * `interim` is how an interim change had the block come or go, and `interimStyled` whether one changed its style.
 */
export type Row = BlockChange & {
  previous: readonly BlockId[];
  chars: readonly VisibleChar[];
  marks: readonly TextMark[];
  text: TextChunkState | undefined;
  diff: TextDiff | undefined;
  restyled: boolean;
  lines?: ReadonlyMap<string, string> | undefined;
  interim?: "added" | "removed" | undefined;
  interimStyled?: boolean;
};

/** `since` is the body before the interim changes, which led to `before`. */
type Bodies = { after: PastBody; before: PastBody | undefined; since: PastBody | undefined };

const interimOf = (block: Block, { before, since }: Bodies): Pick<Row, "interim" | "interimStyled"> => {
  if (!before || !since) return {};
  const [is, was] = [before, since].map(({ blocks }) => blocks.find(({ id }) => id === block.id));
  if (!is || !was) return is || was ? { interim: is ? "added" : "removed" } : {};
  if (is.kind === "embed" || was.kind === "embed") return {};
  const [text, earlier] = [before.chunks[is.chunk], since.chunks[was.chunk]];
  return { interimStyled: !sameStyle(is.style, was.style) || (text !== undefined && earlier !== undefined && !sameLineStyles(text, earlier)) };
};

const rowOf = (each: BlockChange, previous: readonly BlockId[], bodies: Bodies): Row => {
  const { after, before, since } = bodies;
  const interim = interimOf(each.block, bodies);
  if (each.block.kind === "embed") return { ...each, ...interim, previous, chars: [], marks: [], text: undefined, diff: undefined, restyled: false };
  const { chunk } = each.block;
  const [old, now] = [each.change === "added" ? undefined : before?.chunks[chunk], each.change === "removed" ? undefined : after.chunks[chunk]];
  const pieceText = (piece: PieceId) => after.pieces[piece] ?? before?.pieces[piece] ?? since?.pieces[piece];
  const earlier = since?.chunks[chunk];
  const text = now ?? old ?? earlier;
  const chars = now ? VisibleText.of(now.placement, pieceText) : [];
  return {
    ...each,
    ...interim,
    previous,
    text,
    chars,
    marks: AnnotationDiff.marksOf({ before: before?.links, after: after.links, placement: now?.placement ?? Placement.empty, chars, since: since?.links }),
    diff: before && text && TextDiff.of({ before: old?.placement, after: now?.placement, since: since && (earlier?.placement ?? []), pieceText }),
    restyled: old !== undefined && now !== undefined && !sameLineStyles(old, now),
  };
};

const sameLineStyles = (a: TextChunkState, b: TextChunkState): boolean => {
  const listOf = (state: TextChunkState) => JSON.stringify(Object.entries(state.lineStyles).sort(([one], [other]) => (one < other ? -1 : 1)));
  return listOf(a) === listOf(b);
};

/** That of a section where it is not in the body around it, by which all in it is told to come or go with it. */
export const noBody: PastBody = { blocks: [], chunks: {}, pieces: {}, links: [] };

/** At which of the times that `compare` is given the section of `row` is not in the body. */
export const absenceOf = ({ change, interim }: Row) => ({
  after: change === "removed",
  before: change === "added" || interim === "removed",
  since: interim === "added" || (change === "added" && interim === undefined),
});

/** Without `before`, no change is told, and without `since`, no interim one. */
export const compare = (after: PastBody, before: PastBody | undefined, since?: PastBody) => {
  const present = (before ?? after).blocks;
  const withGone = since ? BlockDiff.of(since.blocks, present).blocks.map(({ block }) => block) : present;
  const { blocks, reordered } = BlockDiff.of(withGone, after.blocks);
  const rows = blocks.map((each, index) => rowOf(each, blocks.slice(0, index).map(({ block }) => block.id), { after, before, since }));
  const same = !reordered && rows.every(({ change, styled, diff, restyled, marks }) =>
    change === "kept" && !styled && !restyled && marks.every((mark) => mark.change === undefined) && (!diff || TextDiff.isEmpty(diff)));
  return { rows, reordered, same: before !== undefined && same };
};

type Present = {
  blocks: readonly Block[];
  /** `null` once it was deleted, and `undefined` while it is not known. */
  linkOf: (link: LinkState) => LinkState | null | undefined;
  textOf: (chunk: TextChunkId) => TextChunkState | undefined;
  pieceText: (piece: PieceId) => string | undefined;
};

/** As `noBody`, for a comparison. */
export const noPresent = (session: ClientSession): Present => ({
  blocks: [], linkOf: () => null, textOf: () => undefined, pieceText: session.pieceText,
});

/** `undefined` while the document is not known. */
export const presentOf = (session: ClientSession, document: DocumentId): Present | undefined => {
  const state = session.view({ kind: "document", id: document }) as DocumentState | undefined;
  return state && {
    blocks: state.blocks,
    linkOf: ({ id }) => {
      const link = session.view({ kind: "link", id }) as LinkState | undefined;
      return link?.deleted ? null : link;
    },
    textOf: (chunk) => session.view({ kind: "textChunk", id: chunk }) as TextChunkState | undefined,
    pieceText: session.pieceText,
  };
};

/** Of a block of the past in a comparison: removed when it is gone from the present, and with the text that it had either way. */
const comparedRowOf = (block: Block, previous: readonly BlockId[], past: PastBody, present: Present, marked: boolean): Row => {
  const now = present.blocks.find(({ id }) => id === block.id);
  const kept = { block, change: marked && !now ? "removed" : "kept", styled: false, previous } as const;
  if (block.kind === "embed") return { ...kept, chars: [], marks: [], text: undefined, diff: undefined, restyled: false };
  const text = past.chunks[block.chunk];
  const current = now && present.textOf(block.chunk);
  const pieceText = (piece: PieceId) => past.pieces[piece] ?? present.pieceText(piece);
  const chars = text ? VisibleText.of(text.placement, pieceText) : [];
  const marks = AnnotationDiff.marksOf({ before: undefined, after: past.links, placement: text?.placement ?? Placement.empty, chars });
  // Known to be gone, or known as it is.
  const comparable = marked && text && (!now || current);
  return {
    ...kept,
    styled: marked && now?.kind === "text" && !sameStyle(block.style, now.style),
    text,
    chars,
    marks: marked ? AnnotationDiff.against(marks, present.linkOf, "removed") : marks,
    diff: comparable ? TextDiff.onBefore({ before: text.placement, after: current?.placement, pieceText }) : undefined,
    restyled: marked && text !== undefined && current !== undefined && !sameLineStyles(text, current),
    lines: current && SameLines.of(chars, VisibleText.of(current.placement, pieceText)),
  };
};

const sameStyle = (a: StyleRef | undefined, b: StyleRef | undefined) => (a && StyleRef.key(a)) === (b && StyleRef.key(b));

export const compareWithPresent = (past: PastBody, present: Present, marked: boolean) => {
  const rows = past.blocks.map((block, index) => comparedRowOf(block, past.blocks.slice(0, index).map(({ id }) => id), past, present, marked));
  return { rows, reordered: marked && BlockDiff.of(past.blocks, present.blocks).reordered, same: false };
};

export const annotationNotes: readonly (readonly [AnnotationChange, string])[] = [
  ["added", "注釈を追加"],
  ["changed", "注釈を変更"],
  ["removed", "注釈を削除"],
];

/** What the rail and the marks on the text do not tell, or by color alone. Interim changes are left to their color. */
export const notesOf = ({ block, styled, diff, restyled, marks }: Row): string => [
  ...(styled ? [block.kind === "text" && StyleRef.is(block.style, "heading") ? "見出しに変更" : "ブロックの形式を変更"] : []),
  ...(restyled ? ["行の形式を変更"] : []),
  ...(diff?.moved ? ["テキストを移動"] : []),
  ...annotationNotes.flatMap(([change, note]) => (marks.some((mark) => mark.change === change && !mark.interim) ? [note] : [])),
].join("、");

/** Whether an interim change is in it, a part of the text or a mark on it included. */
export const hasInterim = ({ interim, interimStyled, diff, marks }: Row): boolean =>
  interim !== undefined
  || interimStyled === true
  || marks.some((mark) => mark.interim)
  || (diff !== undefined && (diff.chars.some((char) => char?.kind === "arrived") || diff.statusOnly.some((removed) => removed.interim)));

/** A text block has a rail too while it was added or removed, or an interim change styled it, in the color of the change. */
export const railOf = ({ change, interim, interimStyled }: Row) => {
  if (interim === "removed" || (change === "kept" && (interim === "added" || interimStyled))) return "interim";
  return change === "kept" ? undefined : change;
};
