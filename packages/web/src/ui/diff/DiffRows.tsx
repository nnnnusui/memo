import type { JSX } from "@solidjs/web";
import { createMemo, For, Match, omit, Show, Switch, type ParentProps } from "solid-js";

import { Details, type ReferentId } from "@/core/domain/id";
import type { Block } from "@/core/domain/model/Document";
import { StyleRef } from "@/core/domain/model/Vocabulary";
import { cn } from "@/web/fn/cn";
import { useReadOnly } from "@/web/fn/context/ReadOnly";
import type { TextMark } from "@/web/notes/Referents";
import { Restoring } from "@/web/notes/Restoring";
import type { ClientSession } from "@/web/sync/ClientSession";
import type { RemovedText } from "@/web/text/TextDiff";

import { BlockToolbars } from "../document/BlockToolbars";
import { headingDepth } from "../document/BodyLayout";
import { Railed } from "../document/Rails";
import { noStatus, TextRuns, type RemovedActions } from "../editable/TextRuns";
import { useComparison } from "../history/Comparison";
import { RestoreButton } from "../history/RestoreButton";
import { blockLevelKey } from "../levelColumns";
import type { Operation } from "../operation";
import { ReferentTip } from "../ReferentTip";
import type { PolymorphicAs } from "../render/Polymorphic";
import { StyleTextBlock } from "../style/StyleTextBlock";
import { StyleTextBox } from "../style/StyleTextBox";
import { useAggregates } from "../subscription";
import { annotationNotes, notesOf, railOf, type Row } from "./BodyDiff";

const changeNames = { added: "追加", removed: "削除", styled: "変更" } as const;

/** The color of the rail in words, for who does not see it. */
const RailLabel = (props: { row: Row }) => (
  <Show when={railOf(props.row)}>
    {(change) => (
      <span class="sr-only">
        {change() === "interim" ? "確認中に" : ""}{props.row.block.kind === "embed" ? "セクション" : "ブロック"}を{changeNames[props.row.interimStyled ? "styled" : props.row.change === "removed" ? "removed" : "added"]}
      </span>
    )}
  </Show>
);

type DiffProps = {
  session: ClientSession;
  referent: ReferentId;
  depth: number;
  operation: Operation;
  onOpen: (referent: ReferentId) => void;
};

type PartProps = DiffProps & { row: Row };

/** On the element of each row, with the ID of its block. */
export const diffBlockAttribute = "data-diff-block";

/** On the element of the text of a row, with the ID of its text chunk. */
export const diffChunkAttribute = "data-diff-chunk";

/** What can be restored offers it while the block is selected, as a section does its own actions. */
export const PastBlock = (props: ParentProps<{ part: PartProps; as: PolymorphicAs }> & Record<`data-${string}`, string | number | undefined>) => {
  const readOnly = useReadOnly();
  const comparison = useComparison();
  const steps = createMemo(() => {
    const { session, referent, row: { change, block, previous, text } } = props.part;
    if (change !== "removed" || readOnly()) return [];
    return Restoring.block(session, { document: Details.of(referent), block, held: text?.placement, previous });
  });
  const restorable = () => steps().length > 0;
  return (
    <BlockToolbars {...omit(props, "part", "children")}
      data-level-key={comparison ? blockLevelKey(props.part.row.block.id) : undefined}
      {...{ [diffBlockAttribute]: props.part.row.block.id }}
      class={cn(
        "data-[restorable]:cursor-pointer",
        "data-[restorable]:focus:bg-accent/10 data-[restorable]:hover:bg-accent/5 outline-none",
      )}
      data-restorable={restorable() ? "" : undefined}
      enabled={restorable()}
      focusable={restorable() ? "tab" : undefined}
      section={props.part.row.block.kind === "embed"}
      above={() => (
        <RestoreButton steps={steps()}
          operation={props.part.operation}
          label={props.part.row.block.kind === "embed" ? "セクションを元に戻す" : "ブロックを元に戻す"}
        />
      )}
    >
      <RailLabel row={props.part.row} />
      <Railed shown={props.part.row.block.kind === "embed" || railOf(props.part.row) !== undefined}
        over={props.part.row.block.kind === "text"}
        change={railOf(props.part.row)}
      >
        {props.children}
      </Railed>
    </BlockToolbars>
  );
};

/** What a tooltip tells of a referent is that of the present. */
const PastText = (props: PartProps & { block: Extract<Block, { kind: "text" }> }) => {
  const readOnly = useReadOnly();
  const comparison = useComparison();
  // What can be restored depends on the present, and so does what differs from it.
  useAggregates(() => [
    { kind: "textChunk", id: props.block.chunk },
    ...props.row.marks.filter(({ change }) => comparison || change === "removed").map(({ link }) => ({ kind: "link", id: link.id })),
  ]);
  const place = () => ({ document: Details.of(props.referent), chunk: props.block.chunk });
  const stepsOfText = ({ spans }: RemovedText) => Restoring.text(props.session, { ...place(), spans });
  const stepsOfMark = ({ change, link }: TextMark) =>
    change === "removed" ? Restoring.annotation(props.session, { ...place(), link }) : [];
  const removedActions: RemovedActions = {
    offered: (removed) => !readOnly() && stepsOfText(removed).length > 0,
    content: (removed) => <RestoreButton steps={stepsOfText(removed)} operation={props.operation} label="テキストを元に戻す" />,
  };
  const noteOf = (mark: TextMark) => (
    <Show when={annotationNotes.find(([change]) => change === mark.change)}>
      {(note) => (
        <div class="flex items-center gap-2 text-xs text-dim">
          {mark.interim ? "確認中に" : ""}{note()[1]}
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
          <StyleTextBox class="col-start-2"
            {...{ [diffChunkAttribute]: props.block.chunk }}
          >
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

type EmbedBlock = Extract<Block, { kind: "embed" }>;

/** What differs in a body, in the order of its blocks. `section` draws an embed in it. */
export const DiffRows = (props: DiffProps & {
  rows: readonly Row[];
  section: (row: () => Row, embed: () => EmbedBlock) => JSX.Element;
  fallback?: JSX.Element;
}) => (
  <For each={props.rows} keyed={(row) => row.block.id} fallback={props.fallback}>
    {(row) => (
      <>
        <Show when={notesOf(row())}>
          {(notes) => <p class="col-start-2 text-xs text-dim">{notes()}</p>}
        </Show>
        <Switch>
          <Match when={row().block.kind === "text" ? row().block as Extract<Block, { kind: "text" }> : undefined}>
            {(text) => (
              <PastText session={props.session}
                referent={props.referent}
                depth={props.depth}
                operation={props.operation}
                row={row()}
                block={text()}
                onOpen={props.onOpen}
              />
            )}
          </Match>
          <Match when={row().block.kind === "embed" ? row().block as EmbedBlock : undefined}>
            {(embed) => props.section(row, embed)}
          </Match>
        </Switch>
      </>
    )}
  </For>
);
