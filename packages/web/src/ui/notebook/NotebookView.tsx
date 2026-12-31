import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, For, onSettled, Show, type ParentProps } from "solid-js";

import type { ReferentId, WorkspaceId } from "@/core/domain/id";
import { type ReferentState } from "@/core/domain/model/Referent";
import type { Target } from "@/shared/core/es/runtime/Command";
import { cn } from "@/web/fn/cn";
import { createChangeCount } from "@/web/fn/createChangeCount";
import { Annotate } from "@/web/notes/Annotate";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { AccessPanel } from "../AccessPanel";
import { HeaderMenu } from "../account/HeaderMenu";
import { ButtonMutation } from "../ButtonMutation";
import { EditMode, EditToggle } from "../EditScope";
import { HistorySplit } from "../history/HistoryColumn";
import { HistoryToggle } from "../history/HistoryList";
import { createHistoryScope } from "../history/HistoryScope";
import { IconButton } from "../IconButton";
import { Button } from "@/web/ui/Button";
import { StyleIconButton } from "@/web/ui/style/StyleIconButton";
import { OperationNote, useOperation } from "../operation";
import { ReferentDetail } from "../ReferentDetail";
import { RelationFocusProvider, useRelationFocus } from "../relation/RelationFocus";
import { RelationMapPanel } from "../relation/RelationMapPanel";
import { RelationSidePanel } from "../relation/RelationSidePanel";
import { Resizable, type ResizeEvent } from "../render/Resizable";
import { mayWrite, useRole } from "../role";
import { Icon } from "../icon";
import { KeyGuideList } from "../keyGuide/KeyGuideList";
import { useId } from "../id";
import { usePersistence } from "../layout";
import { accessIcon, addMemoIcon, closeLeftIcon, openLeftIcon, relationMapIcon } from "../icon/names";
import { Scroll } from "../scroll";
import { useAggregates, useWatch } from "../subscription";
import { useRejectionToasts } from "../toast/RejectionToasts";
import { MemoEditor } from "./MemoEditor";
import { ReferentKind } from "@/core/domain/model/Vocabulary";

type Side = { kind: "detail"; referent: ReferentId } | { kind: "map" } | undefined;

const byLabel = (a: ReferentState, b: ReferentState) => Referents.nameOf(a).localeCompare(Referents.nameOf(b));

/** `menus` go to the end of the header. */
export function NotebookView(props: { session: ClientSession; workspace: WorkspaceId; menus?: JSX.Element }) {
  useRejectionToasts(() => props.session, "却下された操作");
  const changeCount = createChangeCount((listener) => props.session.subscribe(listener));
  const role = useRole(() => props.session, () => [props.workspace]);
  const referentIds = useWatch(() => ({ kind: "referentsOf", workspace: props.workspace }));
  useAggregates(() => (referentIds() ?? []).map((id): Target => ({ kind: "referent", id })));
  const referents = createMemo(() => (changeCount(), Referents.referentsOf(props.session, referentIds() ?? [])));
  const memos = createMemo(() => referents().filter((it) => it.kind === ReferentKind.memo));
  const topics = createMemo(() => referents().filter((it) => it.kind === ReferentKind.topic).sort(byLabel));

  const [opened, setMemo] = createSignal<ReferentId>();
  // The first one known stays, though another may arrive before it in the list.
  const first = createMemo((held: ReferentId | undefined) => held ?? memos()[0]?.id);
  const memo = () => opened() ?? first();
  const history = createHistoryScope(memo);
  const historyOpen = () => {
    const id = memo();
    return id !== undefined && history.has(id);
  };
  const [side, setSide] = createSignal<Side>();
  // Whether the left column shows; closed, it is hidden rather than removed, so it keeps its width and its share.
  const [lists, setLists] = createSignal(true);
  const open = (id: ReferentId) => {
    if (Referents.get(props.session, id)?.kind === ReferentKind.memo) setMemo(id);
    else setSide({ kind: "detail", referent: id });
  };
  const adding = useOperation(props.session);
  const addMemo = () => {
    const created = Annotate.newMemo(props.workspace);
    adding.send(created.steps);
    setMemo(created.memo);
  };
  const detail = () => {
    const current = side();
    return current?.kind === "detail" ? current.referent : undefined;
  };

  return (
    <RelationFocusProvider>
      <EditMode label="メモ帳" writable={mayWrite(role())} initial>
        <div class="h-screen flex flex-col">
          <header class="px-4 py-2 border-b border-dim/40 flex items-center gap-3">
            <div class="flex items-center gap-1.5">
              {/* Shown either way, as a toggle: grey while the column is open, and in the main color while it is closed. */}
              <button class="p-1 text-base/none text-main aria-expanded:text-dim hover:text-main"
                type="button"
                aria-label="メモとトピック"
                aria-expanded={lists() ? "true" : "false"}
                title={lists() ? "メモとトピックを閉じる" : "メモとトピックを開く"}
                onClick={() => setLists(!lists())}
              >
                <Icon icon={lists() ? closeLeftIcon : openLeftIcon} />
              </button>
              <h1 class="font-bold text-lg">memo</h1>
            </div>
            <EditToggle class="p-1 text-base/none" />
            <div class="flex items-center gap-1">
              <IconButton as={[StyleIconButton, Button]}
                icon={relationMapIcon}
                label="関係性マップ"
                aria-expanded={side()?.kind === "map" ? "true" : "false"}
                onApply={() => setSide(side()?.kind === "map" ? undefined : { kind: "map" })}
              />
              <HistoryToggle open={historyOpen()}
                disabled={memo() === undefined}
                onToggle={() => {
                  const id = memo();
                  if (id) history.toggle(id);
                }}
              />
              <HeaderMenu label="権限設定" icon={accessIcon}>
                {(close) => <AccessPanel session={props.session} workspace={props.workspace} onClose={close} />}
              </HeaderMenu>
            </div>
            <div class="ml-auto flex items-center gap-3">
              <Show when={import.meta.env.DEV}>
                <a class="text-sm text-link hover:underline"
                  href="#/prototype"
                >プロトタイプ</a>
              </Show>
              {props.menus}
            </div>
          </header>
          <div class="flex-1 min-h-0 flex">
            <ListsColumn open={lists()}>
              {{
                memos: (
                  <>
                    <div class="flex items-center gap-2">
                      <h2 class="font-bold text-sm text-dim">メモ</h2>
                      <IconButton class="ml-auto"
                        as={[StyleIconButton, ButtonMutation]}
                        icon={addMemoIcon}
                        label="新しいメモ"
                        onApply={addMemo}
                      />
                      <button class="p-1 text-base/none text-dim hover:text-main"
                        type="button"
                        aria-label="メモとトピックを閉じる"
                        title="メモとトピックを閉じる"
                        onClick={() => setLists(false)}
                      >
                        <Icon icon={closeLeftIcon} />
                      </button>
                    </div>
                    <OperationNote session={props.session} operation={adding} />
                    <ListScroll>
                      <ReferentList referents={memos()} current={memo()} empty="メモはまだありません" onOpen={setMemo} />
                    </ListScroll>
                  </>
                ),
                topics: (
                  <>
                    <h2 class="font-bold text-sm text-dim">トピック</h2>
                    <ListScroll>
                      <ReferentList referents={topics()} current={detail()} empty="トピックはまだありません" onOpen={open} />
                    </ListScroll>
                  </>
                ),
              }}
            </ListsColumn>
            <main class="flex-1 relative min-w-0 flex">
              <Show when={memo()} fallback={<p class="p-4 text-sm text-dim">メモを選んでください</p>}>
                {(current) => (
                  <HistorySplit session={props.session} memo={current()} scope={history}>
                    <Show when={current()} keyed>
                      {(id) => <MemoEditor session={props.session} memo={id} onOpen={open} />}
                    </Show>
                  </HistorySplit>
                )}
              </Show>
              {/* Above the button of the notifications. */}
              <KeyGuideList class="absolute right-4 bottom-16 z-10" />
            </main>
            <SideColumn session={props.session} workspace={props.workspace} side={side()} onOpen={open} onClose={() => setSide(undefined)} />
          </div>
        </div>
      </EditMode>
    </RelationFocusProvider>
  );
}

/** The share of the height of the left column. */
const memoShare = { min: 0.1, max: 0.9, initial: 0.5 };

/**
 * The share is kept as a ratio of the column, so that it follows the window. Under a `<LayoutPersistence>`, it and the
 * width are saved, as `memo_share` and `lists`.
 */
function ListsColumn(props: { open: boolean; children: { memos: JSX.Element; topics: JSX.Element } }) {
  const [share, setShare] = createSignal(memoShare.initial);
  const clamp = (value: number) => Math.min(memoShare.max, Math.max(memoShare.min, value));
  // The share is saved apart from the width of the column, which its `Resizable` saves under `lists`.
  const persistence = usePersistence(useId("memo_share"));
  onSettled(() => {
    const stored = persistence?.load();
    if (typeof stored === "number" && Number.isFinite(stored)) setShare(clamp(stored));
  });
  let column: HTMLElement | undefined;
  const resize = (event: ResizeEvent) => {
    const height = column?.clientHeight ?? 0;
    if (height === 0) return;
    const next = clamp(event.result.height / height);
    setShare(next);
    if (event.phase === "confirmed") persistence?.save(next);
  };
  return (
    <Resizable class="shrink-0 min-w-40 w-64 max-w-[50vw] border-r border-dim/40 data-[closed]:hidden"
      as="nav"
      id="lists"
      resizable={["right"]}
      handleLabel="メモとトピックの幅"
      aria-label="メモとトピック"
      data-closed={!props.open}
    >
      <div class="h-full grid grid-cols-[minmax(0,1fr)]"
        ref={(element) => (column = element)}
        style={{ "grid-template-rows": `minmax(0, ${share()}fr) minmax(0, ${1 - share()}fr)` }}
      >
        {/* The track sets the height; the one the handle sets is only read, as the share of the column. */}
        <Resizable class="min-w-0 min-h-0 !h-auto pt-3 pb-2 px-3 flex flex-col gap-1"
          as="section"
          resizable={["bottom"]}
          handleLabel="メモとトピックの高さの割合"
          onResize={resize}
          aria-label="メモ"
        >
          {props.children.memos}
        </Resizable>
        <section class="min-w-0 min-h-0 pt-2 pb-3 px-3 border-t border-dim/40 flex flex-col gap-1"
          aria-label="トピック"
        >
          {props.children.topics}
        </section>
      </div>
    </Resizable>
  );
}

function ListScroll(props: ParentProps) {
  return (
    <Scroll class="flex-1 relative min-w-0 min-h-0">
      <Scroll.Viewport class="h-full overscroll-contain">{props.children}</Scroll.Viewport>
      <Scroll.Track class="absolute top-0 -right-2 bottom-0 w-1">
        <Scroll.Thumb class="bg-main/30 hover:bg-main/50 rounded-full" />
      </Scroll.Track>
    </Scroll>
  );
}

function ReferentList(props: {
  referents: readonly ReferentState[];
  current: ReferentId | undefined;
  empty: string;
  onOpen: (referent: ReferentId) => void;
}) {
  return (
    <ul class="flex flex-col text-sm">
      <For each={props.referents} fallback={<li class="text-dim">{props.empty}</li>}>
        {(referent) => (
          <li>
            <button
              class={cn(
                "w-full",
                "px-2 py-1 aria-[current]:bg-link/20 hover:bg-link/10 rounded",
                "text-left truncate aria-[current]:text-link",
              )}
              type="button"
              aria-current={referent.id === props.current ? "true" : undefined}
              title={Referents.nameOf(referent)}
              onClick={() => props.onOpen(referent.id)}
            >
              {Referents.nameOf(referent)}
            </button>
          </li>
        )}
      </For>
    </ul>
  );
}

function SideColumn(props: {
  session: ClientSession;
  workspace: WorkspaceId;
  side: Side;
  onOpen: (referent: ReferentId) => void;
  onClose: () => void;
}) {
  const focus = useRelationFocus();
  return (
    <Show when={props.side !== undefined || focus.referent() !== undefined}>
      <Resizable class="shrink-0 min-w-72 w-[28rem] max-w-[60vw] border-l border-dim/40"
        as="aside"
        id="side"
        resizable={["left"]}
        handleLabel="サイドの幅"
        aria-label="サイド"
      >
        <div class="h-full p-3 flex flex-col gap-3 overflow-y-auto">
        <Show when={props.side?.kind === "detail" ? props.side.referent : undefined} keyed>
          {(referent) => <ReferentDetail session={props.session} referent={referent} onOpen={props.onOpen} onClose={props.onClose} />}
        </Show>
        <Show when={props.side?.kind === "map"}>
          <RelationMapPanel session={props.session} workspace={props.workspace} onOpen={props.onOpen} onClose={props.onClose} />
        </Show>
        <Show when={focus.referent()} keyed>
          {(referent) => <RelationSidePanel session={props.session} workspace={props.workspace} referent={referent} onOpen={props.onOpen} />}
        </Show>
        </div>
      </Resizable>
    </Show>
  );
}
