import { createEffect, createMemo, createSignal, For, Match, omit, onCleanup, Show, Switch, type ParentProps } from "solid-js";

import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import { Details, type BlockId, type DocumentId, type PieceId, type ReferentId, type TextChunkId } from "@/core/domain/id";
import type { Block, DocumentState } from "@/core/domain/model/Document";
import type { LinkState } from "@/core/domain/model/Link";
import { StyleRef } from "@/core/domain/model/Vocabulary";
import { BlockDiff, type BlockChange } from "@/core/domain/readModel/BlockDiff";
import type { PastBody } from "@/core/domain/readModel/PastBody";
import { cn } from "@/web/fn/cn";
import { useReadOnly } from "@/web/fn/context/ReadOnly";
import { createChangeCount } from "@/web/fn/createChangeCount";
import { syncLogger } from "@/web/logger";
import { AnnotationDiff } from "@/web/notes/AnnotationDiff";
import { Referents, type AnnotationChange, type TextMark } from "@/web/notes/Referents";
import { Restoring } from "@/web/notes/Restoring";
import type { ClientSession } from "@/web/sync/ClientSession";
import type { RequestStatus } from "@/web/sync/HistoryFeed";
import { SameLines } from "@/web/text/SameLines";
import { TextDiff, type RemovedText } from "@/web/text/TextDiff";
import { VisibleText, type VisibleChar } from "@/web/text/VisibleText";

import { BlockToolbar } from "../document/BlockToolbar";
import { blockLevelKey } from "../levelColumns";
import { headingDepth, repeatedSection } from "../document/BodyLayout";
import type { PolymorphicAs } from "../render/Polymorphic";
import { StyleBlockRow } from "../style/StyleBlockRow";
import { StyleRailed } from "../style/StyleRailed";
import { StyleTextBlock } from "../style/StyleTextBlock";
import { StyleTextBox } from "../style/StyleTextBox";
import { BodyGrid, Railed } from "../document/Rails";
import { noStatus, TextRuns, type RemovedActions } from "../editable/TextRuns";
import { OperationNote, useOperation, type Operation } from "../operation";
import { ReferentTip } from "../ReferentTip";
import { useAggregate, useAggregates } from "../subscription";
import { momentOf } from "./describeEntry";
import { useComparison } from "./Comparison";
import { useHistoryScope, type ChosenEntry } from "./HistoryScope";
import { RequestNote } from "./RequestNote";
import { RestoreButton } from "./RestoreButton";
import { IconButton } from "../IconButton";
import { Button } from "@/web/ui/Button";
import { StyleIconButton } from "@/web/ui/style/StyleIconButton";
import { hideIcon } from "../icon/names";
import { StyleDimButton } from "@/web/ui/style/StyleDimButton";


type PastProps = {
  session: ClientSession;
  referent: ReferentId;
  entry: ChosenEntry;
  /** Whether what the entry changed is marked, in the body that it is of. */
  marked: boolean;
  depth: number;
  ancestors: readonly ReferentId[];
  onOpen: (referent: ReferentId) => void;
};

/**
 * `previous` are the blocks shown before it. `diff` and `restyled`, whether the style of a line changed, are of its text
 * while the changes are marked. `lines` are those of the present that its lines are the same as, in a comparison.
 */
type Row = BlockChange & {
  previous: readonly BlockId[];
  chars: readonly VisibleChar[];
  marks: readonly TextMark[];
  text: TextChunkState | undefined;
  diff: TextDiff | undefined;
  restyled: boolean;
  lines?: ReadonlyMap<string, string> | undefined;
};

const rowOf = (each: BlockChange, previous: readonly BlockId[], after: PastBody, before: PastBody | undefined): Row => {
  if (each.block.kind === "embed") return { ...each, previous, chars: [], marks: [], text: undefined, diff: undefined, restyled: false };
  const { chunk } = each.block;
  const [old, now] = [each.change === "added" ? undefined : before?.chunks[chunk], each.change === "removed" ? undefined : after.chunks[chunk]];
  const pieceText = (piece: PieceId) => after.pieces[piece] ?? before?.pieces[piece];
  const text = now ?? old;
  const chars = now ? VisibleText.of(now.placement, pieceText) : [];
  return {
    ...each,
    previous,
    text,
    chars,
    marks: AnnotationDiff.marksOf({ before: before?.links, after: after.links, chars }),
    diff: before && text && TextDiff.of({ before: old?.placement, after: now?.placement, pieceText }),
    restyled: old !== undefined && now !== undefined && !sameLineStyles(old, now),
  };
};

const sameLineStyles = (a: TextChunkState, b: TextChunkState): boolean => {
  const listOf = (state: TextChunkState) => JSON.stringify(Object.entries(state.lineStyles).sort(([one], [other]) => (one < other ? -1 : 1)));
  return listOf(a) === listOf(b);
};

/** Without `before`, no change is told. */
const compare = (after: PastBody, before: PastBody | undefined) => {
  const { blocks, reordered } = BlockDiff.of((before ?? after).blocks, after.blocks);
  const rows = blocks.map((each, index) => rowOf(each, blocks.slice(0, index).map(({ block }) => block.id), after, before));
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

/** `undefined` while the document is not known. */
const presentOf = (session: ClientSession, document: DocumentId): Present | undefined => {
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
  const marks = AnnotationDiff.marksOf({ before: undefined, after: past.links, chars });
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

const compareWithPresent = (past: PastBody, present: Present, marked: boolean) => {
  const rows = past.blocks.map((block, index) => comparedRowOf(block, past.blocks.slice(0, index).map(({ id }) => id), past, present, marked));
  return { rows, reordered: marked && BlockDiff.of(past.blocks, present.blocks).reordered, same: false };
};

const annotationNotes: readonly (readonly [AnnotationChange, string])[] = [
  ["added", "注釈を追加"],
  ["changed", "注釈を変更"],
  ["removed", "注釈を削除"],
];

/** What the rail and the marks on the text do not tell, or by color alone. */
const notesOf = ({ block, styled, diff, restyled, marks }: Row): string => [
  ...(styled ? [block.kind === "text" && StyleRef.is(block.style, "heading") ? "見出しに変更" : "ブロックの形式を変更"] : []),
  ...(restyled ? ["行の形式を変更"] : []),
  ...(diff?.moved ? ["テキストを移動"] : []),
  ...annotationNotes.flatMap(([change, note]) => (marks.some((mark) => mark.change === change) ? [note] : [])),
].join("、");

/** A text block has a rail too while it was added or removed, in the color of the change. */
const railOf = ({ change }: Row) => (change === "kept" ? undefined : change);

/** The color of the rail in words, for who does not see it. */
const RailLabel = (props: { row: Row }) => (
  <Show when={railOf(props.row)}>
    {(change) => (
      <span class="sr-only">
        {props.row.block.kind === "embed" ? "セクション" : "ブロック"}を{change() === "added" ? "追加" : "削除"}
      </span>
    )}
  </Show>
);

type PartProps = PastProps & { row: Row; operation: Operation };

/** What can be restored offers it while the block is selected, as a section does its own actions. */
const PastBlock = (props: ParentProps<{ part: PartProps; as: PolymorphicAs }> & Record<`data-${string}`, string | number | undefined>) => {
  const changeCount = createChangeCount((listener) => props.part.session.subscribe(listener));
  const readOnly = useReadOnly();
  const comparison = useComparison();
  const steps = createMemo(() => {
    changeCount();
    const { session, referent, row: { change, block, previous, text } } = props.part;
    if (change !== "removed" || readOnly()) return [];
    return Restoring.block(session, { document: Details.of(referent), block, held: text?.placement, previous });
  });
  const restorable = () => steps().length > 0;
  return (
    <BlockToolbar {...omit(props, "part", "children")}
      data-level-key={comparison ? blockLevelKey(props.part.row.block.id) : undefined}
      class={cn(
        "data-[restorable]:cursor-pointer",
        "data-[restorable]:focus:bg-accent/10 data-[restorable]:hover:bg-accent/5 outline-none",
      )}
      data-restorable={restorable() ? "" : undefined}
      enabled={restorable()}
      focusable={restorable() ? "tab" : undefined}
      section={props.part.row.block.kind === "embed"}
      actions={(
        <RestoreButton steps={steps()}
          operation={props.part.operation}
          label={props.part.row.block.kind === "embed" ? "セクションを元に戻す" : "ブロックを元に戻す"}
        />
      )}
    >
      <RailLabel row={props.part.row} />
      <Railed shown={props.part.row.block.kind === "embed" || railOf(props.part.row) !== undefined}
        change={railOf(props.part.row)}
      >
        {props.children}
      </Railed>
    </BlockToolbar>
  );
};

/** What a tooltip tells of a referent is that of the present. */
const PastText = (props: PartProps & { block: Extract<Block, { kind: "text" }> }) => {
  const changeCount = createChangeCount((listener) => props.session.subscribe(listener));
  const readOnly = useReadOnly();
  const comparison = useComparison();
  // What can be restored depends on the present, and so does what differs from it.
  useAggregates(() => [
    { kind: "textChunk", id: props.block.chunk },
    ...props.row.marks.filter(({ change }) => comparison || change === "removed").map(({ link }) => ({ kind: "link", id: link.id })),
  ]);
  const place = () => ({ document: Details.of(props.referent), chunk: props.block.chunk });
  const stepsOfText = ({ spans }: RemovedText) => (changeCount(), Restoring.text(props.session, { ...place(), spans }));
  const stepsOfMark = ({ change, link }: TextMark) =>
    (changeCount(), change === "removed" ? Restoring.annotation(props.session, { ...place(), link }) : []);
  const removedActions: RemovedActions = {
    offered: (removed) => !readOnly() && stepsOfText(removed).length > 0,
    content: (removed) => <RestoreButton steps={stepsOfText(removed)} operation={props.operation} label="テキストを元に戻す" />,
  };
  const noteOf = (mark: TextMark) => (
    <Show when={annotationNotes.find(([change]) => change === mark.change)}>
      {(note) => (
        <div class="flex items-center gap-2 text-xs text-dim">
          {note()[1]}
          <Show when={!readOnly() && stepsOfMark(mark).length > 0}>
            <span class="ml-auto">
              <RestoreButton steps={stepsOfMark(mark)} operation={props.operation} label="注釈を元に戻す" small />
            </span>
          </Show>
        </div>
      )}
    </Show>
  );
  useAggregates(() => props.row.marks.map(({ referent }) => (referent ? { kind: "referent", id: referent } : undefined)));
  return (
    <PastBlock as={StyleTextBlock}
      part={props}
      data-heading={StyleRef.is(props.block.style, "heading") ? "" : undefined}
      data-depth={headingDepth(props.depth)}
      data-testid="past-text"
    >
      <Show when={props.row.text} fallback={<p class="col-start-2 text-sm text-dim">このテキストは表示できません</p>}>
        {(text) => (
          <StyleTextBox class="col-start-2">
            <TextRuns
              shown={{ chars: props.row.chars, marks: props.row.marks, status: props.row.diff ?? noStatus, lineStyles: text().lineStyles, levelOf: comparison ? (line) => props.row.lines?.get(line) : undefined }}
              tip={(own) => <ReferentTip session={props.session} chunk={props.block.chunk} marks={own()} note={noteOf} onOpen={props.onOpen} />}
              removedActions={removedActions}
            />
          </StyleTextBox>
        )}
      </Show>
    </PastBlock>
  );
};

/**
 * Masked, by its name of the present, until its history is in the list too. `referent` is the section, and `parent` the
 * one whose body it is in.
 */
const PastSection = (props: PartProps & { parent: ReferentId }) => {
  const history = useHistoryScope();
  const changeCount = createChangeCount((listener) => props.session.subscribe(listener));
  useAggregate(() => ({ kind: "referent", id: props.referent }));
  const name = createMemo(() => (changeCount(), Referents.nameOfId(props.session, props.referent)) ?? "セクション");
  const toggle = () => history.toggle(props.referent);
  return (
    <PastBlock as={StyleRailed}
      part={{ ...props, referent: props.parent }}
      data-testid="past-section"
    >
      <StyleBlockRow as="section"
        aria-label={name()}
      >
        <Switch>
          <Match when={props.ancestors.includes(props.referent)}>
            <p class="col-start-2 text-sm text-dim">{repeatedSection}</p>
          </Match>
          <Match when={history.has(props.referent)}>
            <StyleBlockRow>
              <IconButton class="justify-self-end col-start-2"
                as={[StyleIconButton, Button]}
                icon={hideIcon}
                label="セクションを隠す"
                aria-expanded="true"
                onApply={toggle}
              />
              <PastBlocks {...props} depth={props.depth + 1} />
            </StyleBlockRow>
          </Match>
          <Match when={true}>
            <button class="col-start-2 min-w-0 p-2 bg-dim/10 hover:bg-dim/20 rounded text-left text-sm"
              type="button"
              aria-expanded="false"
              onClick={toggle}
            >
              <span class="block truncate">{name()}</span>
              <span class="block text-xs text-dim">押すと、この時点の内容と履歴を表示します</span>
            </button>
          </Match>
        </Switch>
      </StyleBlockRow>
    </PastBlock>
  );
};

type Read = { status: RequestStatus; after?: PastBody | undefined; before?: PastBody | undefined };

/** The body shown before stays, faded, until that of another time is read. */
const PastBlocks = (props: PastProps) => {
  const [read, setRead] = createSignal<Read>({ status: "loading" });
  let asked = 0;
  onCleanup(() => {
    asked = -1;
  });

  const operation = useOperation(props.session);
  const comparison = useComparison();
  const changeCount = createChangeCount((listener) => props.session.subscribe(listener));
  useAggregate(() => ({ kind: "document", id: Details.of(props.referent) }));

  const request = () => ({
    document: Details.of(props.referent),
    at: props.entry.ended,
    since: !comparison && props.entry.referent === props.referent && props.marked ? props.entry.began : undefined,
  });
  const load = async ({ document, at, since }: ReturnType<typeof request>) => {
    const own = ++asked;
    setRead((shown) => ({ ...shown, status: "loading" }));
    try {
      const [after, before] = await Promise.all([
        props.session.pastBody({ document, at }),
        since === undefined ? undefined : props.session.pastBody({ document, at: since - 1 }),
      ]);
      const readable = after && (since === undefined || before);
      if (own === asked) setRead(readable ? { status: "read", after, before } : { status: "unreadable" });
    } catch (error) {
      if (own !== asked) return;
      syncLogger.warn("The past body could not be read: {error}", { error });
      setRead({ status: "failed" });
    }
  };
  createEffect(request, (wanted) => void load(wanted));
  const compared = createMemo(() => {
    const { after, before } = read();
    if (!after || !comparison) return after && compare(after, before);
    changeCount();
    const present = presentOf(props.session, Details.of(props.referent));
    return present ? compareWithPresent(after, present, props.marked) : compare(after, undefined);
  });
  const shown = createMemo(() => read().after);
  createEffect(
    () => ({ document: Details.of(props.referent), body: shown() }),
    ({ document, body }) => (body ? comparison?.keep(document, body) : undefined),
  );

  return (
    <BodyGrid class="aria-busy:opacity-60"
      nested={props.ancestors.length > 0}
      aria-busy={read().status === "loading" ? "true" : undefined}
    >
      <RequestNote class="col-start-2"
        status={read().status}
        what="この時点の本文"
        onRetry={() => void load(request())}
      />
      <Show when={compared()}>
        {(body) => (
          <>
            <Show when={body().same || body().reordered}>
              <p class="col-start-2 text-sm text-dim">{body().same ? "この編集の前後で本文に違いはありません" : "ブロックの順序を変更"}</p>
            </Show>
            <For each={body().rows}
              keyed={(row) => row.block.id}
              fallback={<p class="col-start-2 text-sm text-dim">この時点では本文はまだありません</p>}
            >
              {(row) => (
                <>
                  <Show when={notesOf(row())}>
                    {(notes) => <p class="col-start-2 text-xs text-dim">{notes()}</p>}
                  </Show>
                  <Switch>
                    <Match when={row().block.kind === "text" ? row().block as Extract<Block, { kind: "text" }> : undefined}>
                      {(text) => <PastText {...props} row={row()} operation={operation} block={text()} />}
                    </Match>
                    <Match when={row().block.kind === "embed" ? row().block as Extract<Block, { kind: "embed" }> : undefined}>
                      {(embed) => <PastSection {...props} row={row()} operation={operation} parent={props.referent} referent={embed().referent} ancestors={[...props.ancestors, props.referent]} />}
                    </Match>
                  </Switch>
                </>
              )}
            </For>
            <OperationNote class="col-start-2"
              session={props.session}
              operation={operation}
            />
          </>
        )}
      </Show>
    </BodyGrid>
  );
};

/** Tells of what time the body is. */
export const PastBar = (props: { entry: ChosenEntry; marked: boolean; onMark: (marked: boolean) => void }) => {
  const history = useHistoryScope();
  return (
      <p class="col-start-2 px-2 py-1 bg-link/10 rounded flex flex-wrap items-center gap-2 font-normal text-sm"
        role="status"
      >
        {momentOf(new Date(props.entry.ended))} 時点の本文
        <StyleDimButton class="aria-pressed:border-link/60 text-xs aria-pressed:text-link"
          type="button"
          aria-pressed={props.marked ? "true" : "false"}
          onClick={() => props.onMark(!props.marked)}
        >
          差分を表示
        </StyleDimButton>
        <StyleDimButton class="text-xs"
          type="button"
          onClick={() => history.choose(undefined)}
        >
          最新に戻る
        </StyleDimButton>
      </p>
  );
};

/** A comparison has its own bar over both of its columns. */
export const PastBodyView = (props: Omit<PastProps, "marked">) => {
  const comparison = useComparison();
  const [marked, setMarked] = createSignal(true);
  return (
    <>
      <Show when={!comparison}><PastBar entry={props.entry} marked={marked()} onMark={setMarked} /></Show>
      <PastBlocks {...props} marked={comparison ? comparison.marked() : marked()} />
    </>
  );
};
