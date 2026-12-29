import { createContext, createMemo, createSignal, Show, useContext, type ParentProps } from "solid-js";

import type { ReferentId } from "@/core/domain/id";
import { createChangeCount } from "@/web/fn/createChangeCount";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { Resizable } from "../render/Resizable";
import { BodyHistory } from "./BodyHistory";

export type HistoryColumn = {
  /** Whose history shows, if any. */
  referent: () => ReferentId | undefined;
  toggle: (referent: ReferentId) => void;
};

const HistoryColumnContext = createContext<HistoryColumn | null>(null);

/** `undefined` for a body with no column beside it, such as that in the detail view. */
export const useHistoryColumn = (): HistoryColumn | undefined => useContext(HistoryColumnContext) ?? undefined;

/**
 * `children` on the right, and on the left, while it is asked for, the history of `memo` or of a section in it. Open,
 * it goes on to the memo opened next.
 */
export function HistorySplit(props: ParentProps<{ session: ClientSession; memo: ReferentId }>) {
  const [shown, setShown] = createSignal<{ memo: ReferentId; referent: ReferentId }>();
  const referent = createMemo(() => {
    const current = shown();
    return current && (current.memo === props.memo ? current.referent : props.memo);
  });
  const toggle = (next: ReferentId) => setShown(referent() === next ? undefined : { memo: props.memo, referent: next });
  const changeCount = createChangeCount((listener) => props.session.subscribe(listener));
  const name = (id: ReferentId) => (changeCount(), Referents.nameOfId(props.session, id));

  return (
    <HistoryColumnContext value={{ referent, toggle }}>
      <Show when={referent()} keyed>
        {(id) => (
          <Resizable class="shrink-0 min-w-48 w-72 max-w-[50%] border-r border-dim/40"
            id="history"
            resizable={["right"]}
            handleLabel="履歴の幅"
          >
            <div class="h-full p-3 flex flex-col gap-2 overflow-y-auto">
              <header class="flex items-baseline gap-2">
                <h2 class="shrink-0 font-bold text-sm text-dim">履歴</h2>
                <span class="min-w-0 truncate text-sm">{name(id)}</span>
                <button class="shrink-0 ml-auto text-sm text-dim hover:text-main"
                  type="button"
                  onClick={() => toggle(id)}
                >
                  閉じる
                </button>
              </header>
              <BodyHistory class="p-0 border-0"
                session={props.session}
                referent={id}
              />
            </div>
          </Resizable>
        )}
      </Show>
      <div class="flex-1 min-w-0 p-4 overflow-y-auto">{props.children}</div>
    </HistoryColumnContext>
  );
}
