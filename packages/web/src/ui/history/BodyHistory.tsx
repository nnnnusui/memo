import { createSignal, For, Match, onCleanup, onSettled, Show, Switch } from "solid-js";

import { Details, type ReferentId } from "@/core/domain/id";
import type { HistoryCursor, HistoryEntry } from "@/core/domain/readModel/History";
import { cn } from "@/web/fn/cn";
import { syncLogger } from "@/web/logger";
import type { ClientSession } from "@/web/sync/ClientSession";

import { describeEntry } from "./describeEntry";
import type { ChosenEntry, HistoryState } from "./HistoryColumn";
import { historyButtonClass, RequestNote, type RequestStatus } from "./RequestNote";

const pageSize = 20;

export const HistoryToggle = (props: { open: boolean; onToggle: () => void; class?: string }) => (
  <button class={cn(historyButtonClass, "aria-expanded:text-main", props.class)}
    type="button"
    aria-expanded={props.open ? "true" : "false"}
    onClick={() => props.onToggle()}
  >
    履歴
  </button>
);

/** Of the body of `referent`, as of when this is shown. Pressing the entry chosen leaves the past body. */
export function BodyHistory(props: {
  session: ClientSession;
  referent: ReferentId;
  chosen: ChosenEntry | undefined;
  onChoose: HistoryState["choose"];
  class?: string;
}) {
  const [entries, setEntries] = createSignal<readonly HistoryEntry[]>([]);
  const [next, setNext] = createSignal<HistoryCursor>();
  const [status, setStatus] = createSignal<RequestStatus>("loading");
  let left = false;
  onCleanup(() => {
    left = true;
  });

  const load = async (before: HistoryCursor | undefined) => {
    setStatus("loading");
    try {
      const page = await props.session.history({ document: Details.of(props.referent), before, limit: pageSize });
      if (left) return;
      setStatus(page ? "read" : "unreadable");
      if (!page) return;
      setEntries((shown) => [...shown, ...page.entries]);
      setNext(page.next);
    } catch (error) {
      if (left) return;
      syncLogger.warn("The history could not be read: {error}", { error });
      setStatus("failed");
    }
  };
  onSettled(() => void load(undefined));
  const isChosen = ({ began, ended }: HistoryEntry) => props.chosen?.began === began && props.chosen.ended === ended;

  return (
    <section class={cn("p-2 border border-dim/40 rounded flex flex-col gap-2 text-sm", props.class)}
      aria-label="履歴"
    >
      <ol class="flex flex-col gap-1">
        <For each={entries()}>
          {(entry) => {
            const { who, when, what } = describeEntry(entry, props.session.actor);
            return (
              <li>
                <button
                  class={cn(
                    "w-full",
                    "px-1 aria-pressed:bg-link/20 hover:bg-main/10 rounded",
                    "flex flex-wrap items-baseline gap-x-3",
                    "text-left",
                  )}
                  type="button"
                  aria-pressed={isChosen(entry) ? "true" : "false"}
                  onClick={() => props.onChoose(isChosen(entry) ? undefined : entry)}
                >
                  <span class="text-xs text-dim">{when}</span>
                  <span class="max-w-40 truncate"
                    title={who}
                  >{who}</span>
                  <span class="text-dim">{what}</span>
                </button>
              </li>
            );
          }}
        </For>
      </ol>
      <Show when={status() === "read"}
        fallback={<RequestNote status={status()} what="履歴" onRetry={() => void load(next())} />}
      >
        <Switch>
          <Match when={next()}>
            {(before) => (
              <button class={historyButtonClass}
                type="button"
                onClick={() => void load(before())}
              >
                以前の履歴を表示
              </button>
            )}
          </Match>
          <Match when={entries().length === 0}>
            <p class="text-dim">履歴はまだありません</p>
          </Match>
        </Switch>
      </Show>
    </section>
  );
}
