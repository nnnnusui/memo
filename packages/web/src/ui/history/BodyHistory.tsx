import { createSignal, For, Match, onCleanup, onSettled, Switch } from "solid-js";

import { Details, type ReferentId } from "@/core/domain/id";
import type { HistoryCursor, HistoryEntry } from "@/core/domain/readModel/History";
import { cn } from "@/web/fn/cn";
import { syncLogger } from "@/web/logger";
import type { ClientSession } from "@/web/sync/ClientSession";

import { describeEntry } from "./describeEntry";

const pageSize = 20;

const button = "self-start px-2 py-0.5 border border-dim/40 rounded text-xs text-dim hover:text-main";

export const HistoryToggle = (props: { open: boolean; onToggle: () => void; class?: string }) => (
  <button class={cn(button, "aria-expanded:text-main", props.class)}
    type="button"
    aria-expanded={props.open ? "true" : "false"}
    onClick={() => props.onToggle()}
  >
    履歴
  </button>
);

type Status = "loading" | "failed" | "unreadable" | "read";

/** Of the body of `referent`, as of when this is shown. */
export function BodyHistory(props: { session: ClientSession; referent: ReferentId; class?: string }) {
  const [entries, setEntries] = createSignal<readonly HistoryEntry[]>([]);
  const [next, setNext] = createSignal<HistoryCursor>();
  const [status, setStatus] = createSignal<Status>("loading");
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

  return (
    <section class={cn("p-2 border border-dim/40 rounded flex flex-col gap-2 text-sm", props.class)}
      aria-label="履歴"
    >
      <ol class="flex flex-col gap-1">
        <For each={entries()}>
          {(entry) => {
            const { who, when, what } = describeEntry(entry, props.session.actor);
            return (
              <li class="flex flex-wrap items-baseline gap-x-3">
                <span class="text-xs text-dim">{when}</span>
                <span class="max-w-40 truncate"
                  title={who}
                >{who}</span>
                <span class="text-dim">{what}</span>
              </li>
            );
          }}
        </For>
      </ol>
      <Switch>
        <Match when={status() === "loading"}>
          <p class="text-dim">履歴を読み込んでいます</p>
        </Match>
        <Match when={status() === "unreadable"}>
          <p class="text-dim">この本文の履歴は表示できません</p>
        </Match>
        <Match when={status() === "failed"}>
          <p class="flex flex-wrap items-center gap-2 text-accent"
            role="alert"
          >
            履歴を読み込めません
            <button class={button}
              type="button"
              onClick={() => void load(next())}
            >
              再読み込み
            </button>
          </p>
        </Match>
        <Match when={next()}>
          {(before) => (
            <button class={button}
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
    </section>
  );
}
