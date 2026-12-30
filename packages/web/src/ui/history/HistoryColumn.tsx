import { Show, type ParentProps } from "solid-js";

import type { ReferentId } from "@/core/domain/id";
import { createChangeCount } from "@/web/fn/createChangeCount";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { Resizable } from "../render/Resizable";
import { Scroll } from "../scroll";
import { IconButton } from "../IconButton";
import { Button } from "@/web/ui/Button";
import { StyleIconButton } from "@/web/ui/style/StyleIconButton";
import { closeIcon, compareIcon } from "../icon/names";
import { HistoryList } from "./HistoryList";
import { HistoryScopeContext, type HistoryScope } from "./HistoryScope";

/**
 * `children` on the right, and on the left, while it is asked for, the history of `memo`, of sections in it, or of
 * both.
 */
export function HistorySplit(props: ParentProps<{ session: ClientSession; memo: ReferentId; scope: HistoryScope }>) {
  const changeCount = createChangeCount((listener) => props.session.subscribe(listener));
  const name = () => (changeCount(), Referents.nameOfId(props.session, props.memo));

  return (
    <HistoryScopeContext value={props.scope}>
      <Show when={props.scope.bodies().length > 0}>
        <Resizable class="shrink-0 min-w-48 w-72 max-w-[50%] border-r border-dim/40"
          id="history"
          resizable={["right"]}
          handleLabel="履歴の幅"
        >
          <div class="h-full p-3 flex flex-col gap-2 overflow-y-auto">
            <header class="flex items-center gap-2">
              <h2 class="shrink-0 font-bold text-sm text-dim">履歴</h2>
              <span class="min-w-0 truncate text-sm">{name()}</span>
              <IconButton class="ml-auto"
                as={[StyleIconButton, Button]}
                icon={compareIcon}
                label="現在と並べて表示"
                aria-pressed={props.scope.comparing() ? "true" : "false"}
                onApply={() => props.scope.setComparing(!props.scope.comparing())}
              />
              <IconButton as={[StyleIconButton, Button]}
                icon={closeIcon}
                label="閉じる"
                onApply={() => props.scope.close()}
              />
            </header>
            <HistoryList class="p-0 border-0"
              session={props.session}
              root={props.memo}
            />
          </div>
        </Resizable>
      </Show>
      <Scroll class="flex-1 relative min-w-0">
        {/* The end of the text scrolls clear of the list of guides over it, up to the middle of the page. */}
        <Scroll.Viewport class="h-full p-4 pb-[50vh]">
          {props.children}
        </Scroll.Viewport>
        <Scroll.Track class="absolute top-0 right-1 bottom-0 w-1.5">
          <Scroll.Thumb class="bg-main/30 hover:bg-main/50 rounded-full" />
        </Scroll.Track>
      </Scroll>
    </HistoryScopeContext>
  );
}
