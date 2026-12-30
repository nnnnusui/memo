import { Show, type ParentProps } from "solid-js";

import type { ReferentId } from "@/core/domain/id";
import { createChangeCount } from "@/web/fn/createChangeCount";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { Resizable } from "../render/Resizable";
import { HistoryList } from "./HistoryList";
import { createHistoryScope, HistoryScopeContext } from "./HistoryScope";

/**
 * `children` on the right, and on the left, while it is asked for, the history of `memo`, of sections in it, or of
 * both.
 */
export function HistorySplit(props: ParentProps<{ session: ClientSession; memo: ReferentId }>) {
  const scope = createHistoryScope(() => props.memo);
  const changeCount = createChangeCount((listener) => props.session.subscribe(listener));
  const name = () => (changeCount(), Referents.nameOfId(props.session, props.memo));

  return (
    <HistoryScopeContext value={scope}>
      <Show when={scope.bodies().length > 0}>
        <Resizable class="shrink-0 min-w-48 w-72 max-w-[50%] border-r border-dim/40"
          id="history"
          resizable={["right"]}
          handleLabel="履歴の幅"
        >
          <div class="h-full p-3 flex flex-col gap-2 overflow-y-auto">
            <header class="flex items-baseline gap-2">
              <h2 class="shrink-0 font-bold text-sm text-dim">履歴</h2>
              <span class="min-w-0 truncate text-sm">{name()}</span>
              <button class="shrink-0 ml-auto text-sm text-dim hover:text-main"
                type="button"
                onClick={() => scope.close()}
              >
                閉じる
              </button>
            </header>
            <HistoryList class="p-0 border-0"
              session={props.session}
              root={props.memo}
            />
          </div>
        </Resizable>
      </Show>
      <div class="flex-1 min-w-0 p-4 overflow-y-auto">{props.children}</div>
    </HistoryScopeContext>
  );
}
