import { createEffect, createMemo, createSignal, For, Match, onCleanup, Show, Switch } from "solid-js";

import { Details, type ReferentId } from "@/core/domain/id";
import { cn } from "@/web/fn/cn";
import { createChangeCount } from "@/web/fn/createChangeCount";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";
import { createHistoryFeed, type HistoryFeed } from "@/web/sync/HistoryFeed";

import { IconButton } from "../IconButton";
import { Button } from "@/web/ui/Button";
import { StyleIconButton } from "@/web/ui/style/StyleIconButton";
import { RovingFocus } from "../rovingFocus";
import { historyIcon, showOlderIcon } from "../icon/names";
import { useAggregates } from "../subscription";
import { describeEntry } from "./describeEntry";
import { useHistoryScope } from "./HistoryScope";
import { mergeHistories, type HistoryRow } from "./mergeHistories";
import { RequestNote } from "./RequestNote";

export const HistoryToggle = (props: { open: boolean; onToggle: () => void; disabled?: boolean }) => (
  <RovingFocus.Item as={[StyleIconButton, IconButton]}
    value="history"
    icon={historyIcon}
    label="履歴"
    aria-expanded={props.open ? "true" : "false"}
    disabled={props.disabled}
    onApply={() => props.onToggle()}
  />
);

const rowClass = [
  "w-full",
  "px-1 aria-pressed:bg-link/20 hover:bg-main/10 rounded",
  "flex flex-wrap items-baseline gap-x-3",
  "text-left",
].join(" ");

/** One for each of `bodies`, as long as it is among them. */
const useFeeds = (session: ClientSession, bodies: () => readonly ReferentId[]) => {
  const feeds = new Map<ReferentId, HistoryFeed>();
  const [version, setVersion] = createSignal(0);
  const onChange = () => setVersion((count) => count + 1);
  createEffect(bodies, (wanted) => {
    for (const [referent, feed] of feeds) {
      if (wanted.includes(referent)) continue;
      feed.close();
      feeds.delete(referent);
    }
    for (const referent of wanted) {
      if (!feeds.has(referent)) feeds.set(referent, createHistoryFeed({ session, document: Details.of(referent), onChange }));
    }
    onChange();
  });
  onCleanup(() => {
    for (const feed of feeds.values()) feed.close();
  });
  return createMemo(() => {
    version();
    return [...feeds].map(([referent, feed]) => (
      { referent, feed, entries: feed.entries(), hasMore: feed.hasMore(), status: feed.status() }));
  });
};

/** Pressing the entry chosen shows the present again. */
export function HistoryList(props: { session: ClientSession; root: ReferentId; class?: string }) {
  const scope = useHistoryScope();
  const feeds = useFeeds(props.session, scope.bodies);
  const merged = createMemo(() => mergeHistories(feeds()));
  const status = createMemo(() => {
    const all = feeds().map((each) => each.status);
    return (["loading", "failed", "unreadable"] as const).find((each) => all.includes(each)) ?? "read";
  });
  const retry = () => {
    for (const each of feeds()) if (each.status === "failed") each.feed.retry();
  };
  const changeCount = createChangeCount((listener) => props.session.subscribe(listener));
  useAggregates(() => scope.bodies().map((id) => ({ kind: "referent", id })));
  const nameOf = (id: ReferentId) => (changeCount(), Referents.nameOfId(props.session, id)) ?? "セクション";
  const isChosen = ({ referent, entry }: HistoryRow) => {
    const chosen = scope.chosen();
    // Not by its end, as the latest entry may still grow, such as by what is restored from it.
    return chosen?.referent === referent && chosen.began === entry.began;
  };
  const press = (row: HistoryRow) => {
    const { referent, entry: { began, ended } } = row;
    scope.choose(isChosen(row) ? undefined : { referent, began, ended });
  };

  return (
    <section class={cn("p-2 border border-dim/40 rounded flex flex-col gap-2 text-sm", props.class)}
      aria-label="履歴"
    >
      <ol class="flex flex-col gap-1">
        <li>
          <button class={rowClass}
            type="button"
            aria-pressed={scope.chosen() ? "false" : "true"}
            onClick={() => scope.choose(undefined)}
          >
            最新の状態
          </button>
        </li>
        <For each={merged().rows} keyed={({ referent, entry }) => `${referent}:${entry.began}`}>
          {(row) => {
            const told = createMemo(() => describeEntry(row().entry, props.session.actor));
            const section = () => (row().referent === props.root ? undefined : row().referent);
            return (
              <li class="data-[section]:pl-2 data-[section]:border-l-2 border-dim/30"
                data-section={section() && ""}
              >
                <button class={rowClass}
                  type="button"
                  aria-pressed={isChosen(row()) ? "true" : "false"}
                  onClick={() => press(row())}
                >
                  <Show when={section()}>
                    {(id) => <span class="w-full truncate text-xs">{nameOf(id())}</span>}
                  </Show>
                  <span class="text-xs text-dim">{told().when}</span>
                  <span class="max-w-40 truncate"
                    title={told().who}
                  >{told().who}</span>
                  <span class="text-dim">{told().what}</span>
                </button>
              </li>
            );
          }}
        </For>
      </ol>
      <Show when={status() === "read"} fallback={<RequestNote status={status()} what="履歴" onRetry={retry} />}>
        <Switch>
          <Match when={merged().next}>
            {(next) => (
              <IconButton class="self-center"
                as={[StyleIconButton, Button]}
                icon={showOlderIcon}
                label="以前の履歴を表示"
                onApply={() => feeds().find(({ referent }) => referent === next())?.feed.more()}
              />
            )}
          </Match>
          <Match when={merged().rows.length === 0}>
            <p class="text-dim">履歴はまだありません</p>
          </Match>
        </Switch>
      </Show>
    </section>
  );
}
