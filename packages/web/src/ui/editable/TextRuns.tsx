import type { JSX } from "@solidjs/web";
import { For, Match, onSettled, Show, Switch, type Accessor, type ParentProps } from "solid-js";

import { charKey, type LineStyle } from "@/core/domain/editing/TextChunk";
import { StyleRef } from "@/core/domain/model/Vocabulary";
import { cn } from "@/web/fn/cn";
import type { AnnotationChange, TextMark } from "@/web/notes/Referents";
import type { CharStatus, EditStatus, RejectedEdit, StatusOnly } from "@/web/text/EditStatus";
import type { AddedChar, ArrivedChar, GoneChar, RemovedText, TextDiff } from "@/web/text/TextDiff";
import { LineMarks, type LineMark } from "@/web/text/LineMarks";
import type { VisibleChar } from "@/web/text/VisibleText";
import { RejectionActions, type StatusActions } from "@/web/ui/RejectionActions";
import { TextTip } from "@/web/ui/TextTip";

import { levelClass } from "../levelColumns";
import { statusOnlyAttribute } from "./domText";

type RunStatus = CharStatus | AddedChar | ArrivedChar | GoneChar;

/** The `key` of a run is its first character, its marks and its status, so that it keeps its element as its text grows. */
type Item
  = | { kind: "run"; key: string; text: string; marks: TextMark[]; status: RunStatus | undefined; level: string | undefined }
    | { kind: "statusOnly"; key: string; item: StatusOnly | RemovedText }
    | { kind: "line"; key: string; mark: LineMark };

const statusKeyOf = (status: RunStatus | undefined): string => {
  if (status?.kind === "rejected") return `rejected:${status.rejection.id}`;
  return status?.kind === "gone" ? `gone:${status.removed.key}` : status?.kind ?? "";
};

const keyOf = (marks: readonly TextMark[], status: RunStatus | undefined): string =>
  `${marks.map((mark) => `${mark.link.id}:${mark.change ?? ""}:${mark.interim ? "interim" : ""}`).join("\n")}|${statusKeyOf(status)}`;

/** A mark whose ends are not both visible, or are out of order after a move, is left out. With `levelOf`, a run ends with its line. */
const itemsOf = ({ chars, marks, status, lineStyles, levelOf }: Shown): Item[] => {
  const lines = LineMarks.of(chars, lineStyles);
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
    const startsLine = levelOf !== undefined && (index === 0 || chars[index - 1]?.text === "\n");
    if (!startsLine && last?.kind === "run" && keyOf(last.marks, last.status) === keyOf(own, charStatus)) last.text += char.text;
    else {
      const key = `${char.ref.piece}:${char.ref.offset}|${keyOf(own, charStatus)}`;
      items.push({ kind: "run", key, text: char.text, marks: own, status: charStatus, level: startsLine ? levelOf(charKey(char.ref)) : undefined });
    }
    addStatusOnly(index);
  });
  return items;
};

const markStateOf = (marks: readonly TextMark[]): "rejected" | "pending" | "interim" | AnnotationChange | undefined => {
  if (marks.some((mark) => mark.status?.kind === "rejected")) return "rejected";
  if (marks.some((mark) => mark.status?.kind === "pending")) return "pending";
  if (marks.some((mark) => mark.interim)) return "interim";
  return (["removed", "added", "changed"] as const).find((change) => marks.some((mark) => mark.change === change));
};

const Rejected = (p: ParentProps<{
  rejection: RejectedEdit;
  actions: StatusActions;
  class: string;
  status: string;
  marked?: boolean;
  level?: string | undefined;
}>) => (
  <TextTip class={p.class}
    tip={<RejectionActions rejection={p.rejection} actions={p.actions} />}
    label="却下された編集"
    pinnable={false}
    compact
  >
    <span class={cn(levelClass, "data-[marked]:bg-link/20 data-[marked]:rounded-sm")}
      data-level-key={p.level}
      data-status={p.status}
      data-marked={p.marked}
    >
      {p.children}
    </span>
  </TextTip>
);

/** A line break that changed is drawn, as it would not be seen otherwise. */
const withLineBreaks = (text: string): string => text.replaceAll("\n", "↵\n");

/** `editable` leaves out what would be read as text. */
const RunText = (p: { text: string; status: RunStatus | undefined; level: string | undefined; editable: boolean }) => {
  const changed = () => (p.editable ? p.text : withLineBreaks(p.text));
  return (
    <Switch>
      <Match when={p.status?.kind === "added"}>
        <ins class={cn(levelClass, "bg-added/25 rounded-sm no-underline")}
          data-level-key={p.level}
        >{changed()}</ins>
      </Match>
      <Match when={p.status?.kind === "arrived"}>
        <ins class={cn(levelClass, "bg-interim/30 rounded-sm no-underline")}
          data-level-key={p.level}
          data-interim=""
        >{changed()}</ins>
      </Match>
      <Match when={p.status?.kind === "gone"}>
        <del class={cn(levelClass, "bg-accent/25 rounded-sm no-underline")}
          data-level-key={p.level}
        >{changed()}</del>
      </Match>
      <Match when={true}>
        <span
          class={cn(
            levelClass,
            "data-[status=pending]:opacity-60",
            "data-[status=pending]:underline data-[status=pending]:decoration-dotted",
            "data-[status=pending]:decoration-dim data-[status=pending]:underline-offset-4",
          )}
          data-level-key={p.level}
          data-status={p.status?.kind === "pending" ? "pending" : undefined}
        >{p.text}</span>
      </Match>
    </Switch>
  );
};

/** What restores a text that a diff tells to be removed. `offered` says whether there is one. */
export type RemovedActions = { offered: (removed: RemovedText) => boolean; content: (removed: RemovedText) => JSX.Element };

const StatusOnlyView = (p: { item: StatusOnly | RemovedText; actions: StatusActions; removedActions: RemovedActions | undefined }) => {
  const attributes = { [statusOnlyAttribute]: "", contenteditable: "false" } as const;
  const item = () => p.item;
  const interim = () => {
    const shown = item();
    return shown.kind === "removed" && shown.interim ? "" : undefined;
  };
  const text = () => (
    <del {...attributes}
      class="bg-accent/25 data-[interim]:bg-interim/30 rounded-sm no-underline data-[interim]:line-through"
      data-interim={interim()}
    >{withLineBreaks(item().text)}</del>
  );
  const removed = () => (
    <Show when={p.removedActions?.offered(item() as RemovedText) ? p.removedActions : undefined} fallback={text()}>
      {(removedActions) => <TextTip tip={removedActions().content(item() as RemovedText)} compact>{text()}</TextTip>}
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
          <Rejected class="text-accent line-through decoration-dim"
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

export type ShownStatus = { chars: readonly (RunStatus | undefined)[]; statusOnly: (EditStatus | TextDiff)["statusOnly"] };

export type Shown = {
  chars: readonly VisibleChar[];
  marks: readonly TextMark[];
  status: ShownStatus | TextDiff;
  lineStyles: Readonly<Record<string, LineStyle>>;
  /** In a comparison, the key that the line named by its first character is level by, as `levelColumns` reads it. */
  levelOf?: ((line: string) => string | undefined) | undefined;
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

/** `onDrawn` is called once the runs are in the DOM, which is later than rendering them. */
export const TextRuns = (p: {
  shown: Shown;
  tip: (marks: Accessor<readonly TextMark[]>) => JSX.Element;
  removedActions?: RemovedActions;
  actions?: StatusActions | undefined;
  /** Whether what is drawn is read as text again. */
  editable?: boolean;
  onDrawn?: () => void;
}) => {
  const items = () => itemsOf(p.shown);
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
              const gone = () => {
                const status = run().status;
                return status?.kind === "gone" && p.removedActions?.offered(status.removed) ? status.removed : undefined;
              };
              const text = () => <RunText text={run().text} status={run().status} level={run().level} editable={p.editable === true} />;
              return (
                <Switch>
                  <Match when={gone()}>
                    {(removed) => <TextTip tip={p.removedActions?.content(removed())} compact>{text()}</TextTip>}
                  </Match>
                  <Match when={rejection()}>
                    {(rejected) => (
                      <Rejected class="text-dim line-through decoration-accent"
                        marked={marked()}
                        rejection={rejected()}
                        actions={actions()}
                        status="rejected"
                        level={run().level}
                      >
                        {run().text}
                      </Rejected>
                    )}
                  </Match>
                  <Match when={marked()}>
                    <TextTip
                      class={cn(
                        "bg-link/20 data-[state=added]:bg-added/25 data-[state=changed]:bg-added/25",
                        "data-[state=interim]:bg-interim/30 data-[state=pending]:bg-link/10",
                        "data-[state=rejected]:bg-accent/15 data-[state=removed]:bg-accent/15 rounded-sm",
                        "data-[summoned]:ring-1 data-[summoned]:ring-link",
                        "underline data-[state=changed]:decoration-dashed data-[state=pending]:decoration-dotted",
                        "data-[state=rejected]:decoration-wavy data-[state=removed]:decoration-dashed decoration-link",
                        "data-[state=added]:decoration-added data-[state=changed]:decoration-added",
                        "data-[state=interim]:decoration-interim data-[state=rejected]:decoration-accent",
                        "data-[state=removed]:decoration-accent underline-offset-4",
                      )}
                      state={markStateOf(run().marks)}
                      tip={p.tip(() => run().marks)}
                      label="注釈の表示"
                      of={run().marks.map((mark) => mark.link.id).join(" ")}
                      pinnable={false}
                    >
                      {text()}
                    </TextTip>
                  </Match>
                  <Match when={true}>{text()}</Match>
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
