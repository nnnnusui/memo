import { createContext, createMemo, createSignal, Show, useContext, type ParentProps } from "solid-js";

import type { ReferentId } from "@/core/domain/id";
import type { HistoryEntry } from "@/core/domain/readModel/History";
import { createChangeCount } from "@/web/fn/createChangeCount";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { Resizable } from "../render/Resizable";
import { BodyHistory } from "./BodyHistory";

/** The entry whose past body shows in place of the present one. */
export type ChosenEntry = Pick<HistoryEntry, "began" | "ended">;

type HistoryColumn = {
  /** Whose history shows, if any. */
  referent: () => ReferentId | undefined;
  chosen: () => ChosenEntry | undefined;
  toggle: (referent: ReferentId) => void;
  choose: (entry: ChosenEntry | undefined) => void;
};

/** Of one body. `inPlace`: whether its history shows where the body is, for want of a column. */
export type HistoryState = {
  open: () => boolean;
  inPlace: () => boolean;
  chosen: () => ChosenEntry | undefined;
  toggle: () => void;
  /** `undefined` for the present. */
  choose: (entry: ChosenEntry | undefined) => void;
};

const HistoryColumnContext = createContext<HistoryColumn | null>(null);

/** In the column, or in place for a body with no column beside it, such as that in the detail view. */
export const useHistory = (referent: () => ReferentId): HistoryState => {
  const column = useContext(HistoryColumnContext);
  const [open, setOpen] = createSignal(false);
  const [chosen, setChosen] = createSignal<ChosenEntry>();
  if (column) {
    const own = () => column.referent() === referent();
    return {
      open: own, inPlace: () => false, chosen: () => (own() ? column.chosen() : undefined),
      toggle: () => column.toggle(referent()), choose: column.choose,
    };
  }
  return {
    open, inPlace: open, chosen,
    toggle: () => {
      setChosen(undefined);
      setOpen((current) => !current);
    },
    choose: (entry) => setChosen(entry),
  };
};

/**
 * `children` on the right, and on the left, while it is asked for, the history of `memo` or of a section in it. Open,
 * it goes on to the memo opened next.
 */
export function HistorySplit(props: ParentProps<{ session: ClientSession; memo: ReferentId }>) {
  const [shown, setShown] = createSignal<{ memo: ReferentId; referent: ReferentId; chosen?: ChosenEntry | undefined }>();
  const referent = createMemo(() => {
    const current = shown();
    return current && (current.memo === props.memo ? current.referent : props.memo);
  });
  const chosen = createMemo(() => {
    const current = shown();
    return current?.memo === props.memo ? current.chosen : undefined;
  });
  const choose = (entry: ChosenEntry | undefined) => {
    const current = referent();
    if (current) setShown({ memo: props.memo, referent: current, chosen: entry });
  };
  const toggle = (next: ReferentId) => setShown(referent() === next ? undefined : { memo: props.memo, referent: next });
  const changeCount = createChangeCount((listener) => props.session.subscribe(listener));
  const name = (id: ReferentId) => (changeCount(), Referents.nameOfId(props.session, id));

  return (
    <HistoryColumnContext value={{ referent, chosen, toggle, choose }}>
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
                chosen={chosen()}
                onChoose={choose}
              />
            </div>
          </Resizable>
        )}
      </Show>
      <div class="flex-1 min-w-0 p-4 overflow-y-auto">{props.children}</div>
    </HistoryColumnContext>
  );
}
