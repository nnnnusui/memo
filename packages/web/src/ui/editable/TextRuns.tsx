import type { JSX } from "@solidjs/web";
import { For, Match, onSettled, Show, Switch, type Accessor, type ParentProps } from "solid-js";

import type { LineStyle } from "@/core/domain/editing/TextChunk";
import { StyleRef } from "@/core/domain/model/Vocabulary";
import type { AnnotationChange, TextMark } from "@/web/notes/Referents";
import type { CharStatus, EditStatus, RejectedEdit, StatusOnly } from "@/web/text/EditStatus";
import type { AddedChar, RemovedText, TextDiff } from "@/web/text/TextDiff";
import { LineMarks, type LineMark } from "@/web/text/LineMarks";
import type { VisibleChar } from "@/web/text/VisibleText";
import { RejectionActions, type StatusActions } from "@/web/ui/RejectionActions";
import { TextTip } from "@/web/ui/TextTip";

import { statusOnlyAttribute } from "./domText";

type RunStatus = CharStatus | AddedChar;

/** The `key` of a run is its first character, its marks and its status, so that it keeps its element as its text grows. */
type Item
  = | { kind: "run"; key: string; text: string; marks: TextMark[]; status: RunStatus | undefined }
    | { kind: "statusOnly"; key: string; item: StatusOnly | RemovedText }
    | { kind: "line"; key: string; mark: LineMark };

const statusKeyOf = (status: RunStatus | undefined): string =>
  status === undefined ? "" : status.kind === "rejected" ? `rejected:${status.rejection.id}` : status.kind;

const keyOf = (marks: readonly TextMark[], status: RunStatus | undefined): string =>
  `${marks.map((mark) => `${mark.link.id}:${mark.change ?? ""}`).join("\n")}|${statusKeyOf(status)}`;

/** A mark whose ends are not both visible, or are out of order after a move, is left out. */
const itemsOf = (
  chars: readonly VisibleChar[],
  marks: readonly TextMark[],
  status: EditStatus | TextDiff,
  lines: readonly LineMark[],
): Item[] => {
  const covering = chars.map(() => [] as TextMark[]);
  for (const mark of marks) {
    if (mark.start < 0 || mark.end < mark.start) continue;
    for (let index = mark.start; index <= mark.end; index++) covering[index]?.push(mark);
  }
  const after = new Map<number, (StatusOnly | RemovedText)[]>();
  for (const item of status.statusOnly) after.set(item.after, [...(after.get(item.after) ?? []), item]);
  const lineAfter = new Map(lines.map((mark) => [mark.after, mark]));
  const items: Item[] = [];
  const addStatusOnly = (index: number) => {
    const line = lineAfter.get(index);
    if (line) items.push({ kind: "line", key: line.key, mark: line });
    for (const item of after.get(index) ?? []) items.push({ kind: "statusOnly", key: item.key, item });
  };
  addStatusOnly(-1);
  chars.forEach((char, index) => {
    const own = covering[index] ?? [];
    const charStatus = status.chars[index];
    const last = items.at(-1);
    if (last?.kind === "run" && keyOf(last.marks, last.status) === keyOf(own, charStatus)) last.text += char.text;
    else {
      const key = `${char.ref.piece}:${char.ref.offset}|${keyOf(own, charStatus)}`;
      items.push({ kind: "run", key, text: char.text, marks: own, status: charStatus });
    }
    addStatusOnly(index);
  });
  return items;
};

const rejectedWriteClass = "text-accent line-through decoration-dim";
const rejectedRemovalClass = "text-dim line-through decoration-accent";
const markClass = [
  "rounded-sm bg-link/20 underline decoration-link underline-offset-4",
  "data-[state=pending]:bg-link/10 data-[state=pending]:decoration-dotted",
  "data-[state=rejected]:bg-accent/15 data-[state=rejected]:decoration-accent data-[state=rejected]:decoration-wavy",
  "data-[state=added]:bg-added/25 data-[state=added]:decoration-added",
  "data-[state=changed]:bg-added/25 data-[state=changed]:decoration-added data-[state=changed]:decoration-dashed",
  "data-[state=removed]:bg-accent/15 data-[state=removed]:decoration-accent data-[state=removed]:decoration-dashed",
].join(" ");

const markStateOf = (marks: readonly TextMark[]): "rejected" | "pending" | AnnotationChange | undefined => {
  if (marks.some((mark) => mark.status?.kind === "rejected")) return "rejected";
  if (marks.some((mark) => mark.status?.kind === "pending")) return "pending";
  return (["removed", "added", "changed"] as const).find((change) => marks.some((mark) => mark.change === change));
};
const pendingClass = [
  "data-[status=pending]:opacity-60 data-[status=pending]:underline data-[status=pending]:decoration-dotted",
  "data-[status=pending]:decoration-dim data-[status=pending]:underline-offset-4",
].join(" ");

const Rejected = (p: ParentProps<{
  rejection: RejectedEdit;
  actions: StatusActions;
  class: string;
  status: string;
  marked?: boolean;
}>) => (
  <TextTip class={p.class}
    tip={<RejectionActions rejection={p.rejection} actions={p.actions} />}
    pinnable={false}
    compact
  >
    <span class="data-[marked]:bg-link/20 data-[marked]:rounded-sm"
      data-status={p.status}
      data-marked={p.marked}
    >
      {p.children}
    </span>
  </TextTip>
);

/** A line break that changed is drawn, as it would not be seen otherwise. */
const withLineBreaks = (text: string): string => text.replaceAll("\n", "↵\n");

const RunText = (p: { text: string; status: RunStatus | undefined }) => (
  <Show when={p.status?.kind === "added"}
    fallback={(
      <span class={pendingClass}
        data-status={p.status?.kind === "pending" ? "pending" : undefined}
      >{p.text}</span>
    )}
  >
    <ins class="bg-added/25 rounded-sm no-underline">{withLineBreaks(p.text)}</ins>
  </Show>
);

/** The toolbar of a text that a diff tells to be removed. `offered` says whether there is one. */
export type RemovedActions = { offered: (removed: RemovedText) => boolean; content: (removed: RemovedText) => JSX.Element };

const StatusOnlyView = (p: { item: StatusOnly | RemovedText; actions: StatusActions; removedActions: RemovedActions | undefined }) => {
  const attributes = { [statusOnlyAttribute]: "", contenteditable: "false" } as const;
  const item = () => p.item;
  const text = () => (
    <del {...attributes} class="bg-accent/15 rounded-sm text-dim line-through decoration-accent">{withLineBreaks(item().text)}</del>
  );
  const removed = () => (
    <Show when={p.removedActions?.offered(item() as RemovedText) ? p.removedActions : undefined} fallback={text()}>
      {(removedActions) => <TextTip tip={removedActions().content(item() as RemovedText)} toolbar="削除されたテキストの操作">{text()}</TextTip>}
    </Show>
  );
  return (
    <Show
      when={item().kind === "rejectedWrite" ? item() as Extract<StatusOnly, { kind: "rejectedWrite" }> : undefined}
      fallback={(
        <Show when={item().kind === "removed"}
          fallback={<s {...attributes} class="select-none text-dim" title="削除を送信中">{item().text}</s>}
        >
          {removed()}
        </Show>
      )}
    >
      {(write) => (
        <span {...attributes} class="select-none">
          <Rejected class={rejectedWriteClass}
            rejection={write().rejection}
            actions={p.actions}
            status="rejectedWrite"
          >
            {write().text}
          </Rejected>
        </span>
      )}
    </Show>
  );
};

export type Shown = {
  chars: readonly VisibleChar[];
  marks: readonly TextMark[];
  status: EditStatus | TextDiff;
  lineStyles: Readonly<Record<string, LineStyle>>;
};

export const noStatus: EditStatus = { chars: [], statusOnly: [] };
export const noLineStyles: Readonly<Record<string, LineStyle>> = {};

const lineGlyph = (style: StyleRef): string => {
  if (StyleRef.is(style, "list")) return "•";
  return StyleRef.is(style, "quote") ? "│" : "◦";
};

const LineMarkView = (p: { mark: LineMark }) => (
  <span class="select-none pr-1 text-dim" {...{ [statusOnlyAttribute]: "" }} contenteditable="false" data-line-style={p.mark.style}>
    {lineGlyph(p.mark.style)}
  </span>
);

const noActions: StatusActions = { resend: () => {}, discard: () => {}, describe: () => "" };

/** Of what holds the runs, edited or not, so that a text keeps its place whichever draws it. */
export const textBoxClass = "min-h-12 p-2 leading-relaxed whitespace-pre-wrap";

/** `onDrawn` is called once the runs are in the DOM, which is later than rendering them. */
export const TextRuns = (p: {
  shown: Shown;
  tip: (marks: Accessor<readonly TextMark[]>) => JSX.Element;
  removedActions?: RemovedActions;
  actions?: StatusActions | undefined;
  onDrawn?: () => void;
}) => {
  const items = () => itemsOf(p.shown.chars, p.shown.marks, p.shown.status, LineMarks.of(p.shown.chars, p.shown.lineStyles));
  const actions = () => p.actions ?? noActions;
  onSettled(() => p.onDrawn?.());
  return (
    <>
      {/* Keyed by content rather than by object, so that an open tooltip stays open when other text changes. */}
      <For each={items()} keyed={(item) => item.key}>
        {(item) => (
          <Show
            when={item().kind === "run" ? item() as Extract<Item, { kind: "run" }> : undefined}
            fallback={(
              <Show
                when={item().kind === "line" ? item() as Extract<Item, { kind: "line" }> : undefined}
                fallback={<StatusOnlyView item={(item() as Extract<Item, { kind: "statusOnly" }>).item} actions={actions()} removedActions={p.removedActions} />}
              >
                {(line) => <LineMarkView mark={line().mark} />}
              </Show>
            )}
          >
            {(run) => {
              const marked = () => run().marks.length > 0;
              const rejection = () => {
                const status = run().status;
                return status?.kind === "rejected" ? status.rejection : undefined;
              };
              return (
                <Switch>
                  <Match when={rejection()}>
                    {(rejected) => (
                      <Rejected class={rejectedRemovalClass}
                        marked={marked()}
                        rejection={rejected()}
                        actions={actions()}
                        status="rejected"
                      >
                        {run().text}
                      </Rejected>
                    )}
                  </Match>
                  <Match when={marked()}>
                    <TextTip class={markClass}
                      state={markStateOf(run().marks)}
                      tip={p.tip(() => run().marks)}
                      pinnable={false}
                    >
                      <RunText text={run().text} status={run().status} />
                    </TextTip>
                  </Match>
                  <Match when={true}>
                    <RunText text={run().text} status={run().status} />
                  </Match>
                </Switch>
              );
            }}
          </Show>
        )}
      </For>
      <Show when={p.shown.chars.at(-1)?.text === "\n"}>
        <br />
      </Show>
    </>
  );
};
