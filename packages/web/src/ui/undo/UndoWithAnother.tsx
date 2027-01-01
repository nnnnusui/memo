import { createMemo, createSignal, For, onCleanup, onSettled, Show, type ParentProps } from "solid-js";

import { WorkspaceAccess } from "@/core/authz/Access";
import type { Role } from "@/core/authz/Role";
import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import { type BlockId, PieceId, type TextChunkId } from "@/core/domain/id";
import type { DocumentState } from "@/core/domain/model/Document";
import { startLocalServer } from "@/server/LocalServer";
import { Actor } from "@/shared/core/es/Actor";
import { Annotate } from "@/web/notes/Annotate";
import { connectClient, type ClientSession } from "@/web/sync/ClientSession";
import { followSession } from "@/web/sync/followSession";
import { seedNote } from "@/web/sync/seed";
import { VisibleText } from "@/web/text/VisibleText";

import { Button } from "../Button";
import { EditMode } from "../EditScope";
import { createHistoryScope, HistoryScopeContext } from "../history/HistoryScope";
import { KeyGuideProvider } from "../keyGuide";
import { KeyGuideList } from "../keyGuide/KeyGuideList";
import { MemoEditor } from "../notebook/MemoEditor";
import { RelationFocusProvider } from "../relation/RelationFocus";
import { mayWrite, useRole } from "../role";
import { StyleDimButton } from "../style/StyleDimButton";
import { SubscriptionProvider } from "../subscription";
import { useRejectionToasts } from "../toast/RejectionToasts";
import { ToastProvider } from "../toast/Toasts";
import { UndoScope, UndoStacksProvider } from ".";
import { useFlows } from "./UndoContext";

export const [me, other] = ["自分", "相手"] as const;

const charsOf = (session: ClientSession, chunk: TextChunkId) => {
  const state = session.view({ kind: "textChunk", id: chunk }) as TextChunkState | undefined;
  return state ? VisibleText.of(state.placement, session.pieceText) : [];
};

/** What the user is taken to have done: a sentence, a topic on it, and a block with a text. */
type Done = { sentence: TextChunkId; topicDetails: TextChunkId; added: BlockId };

/** A memo of the other user, on a server in the page. */
const openMemo = async () => {
  const server = startLocalServer();
  const seeded = seedNote(server, other, { [me]: "editor" });
  await seeded.stored;
  const connect = (name: string) => followSession(connectClient(server, Actor.user(name)));
  const sessions = { mine: connect(me), theirs: connect(other) };
  return {
    ...seeded,
    ...sessions,
    close: () => {
      for (const session of Object.values(sessions)) session.disconnect();
      server.stop();
    },
  };
};

type Memo = Awaited<ReturnType<typeof openMemo>>;

/** Goes on the undo stack around, as what the user does there. */
const Doing = (props: { memo: Memo; onDone: (done: Done) => void }) => {
  const { mine, document, workspace } = props.memo;
  const flows = useFlows(mine);
  const release = mine.retain({ kind: "document", id: document });
  onCleanup(release);
  onSettled(() => {
    // Acting tells the listener below again.
    let begun = false;
    const act = () => {
      if (begun) return true;
      const last = (mine.view({ kind: "document", id: document }) as DocumentState | undefined)?.blocks.at(-1);
      if (!last) return false;
      begun = true;
      const write = (chunk: TextChunkId, text: string) =>
        flows.submitFlow([{ target: { kind: "textChunk", id: chunk }, kind: "writeText", payload: { piece: { id: PieceId.generate(), text }, after: null } }]);
      const first = Annotate.newTextBlock(document, last.id);
      mine.submitFlow(first.steps);
      write(first.chunk, "リンゴは木に実る果物。");
      const chars = charsOf(mine, first.chunk);
      const topic = Annotate.toNewTopic({ chunk: first.chunk, start: chars[0]!.ref, end: chars[2]!.ref, text: "リンゴ" }, workspace);
      flows.submitFlow(topic);
      const second = Annotate.newTextBlock(document, first.block);
      flows.submitFlow(second.steps);
      write(second.chunk, "赤いものも青いものもある。");
      props.onDone({
        sentence: first.chunk,
        topicDetails: topic.find(({ target }) => target.kind === "textChunk")!.target.id as TextChunkId,
        added: second.block,
      });
      return true;
    };
    if (act()) return;
    const stop = mine.subscribe(() => {
      if (act()) stop();
    });
    return stop;
  });
  return null;
};

const Pane = (props: ParentProps<{ session: ClientSession; memo: Memo; label: string }>) => {
  useRejectionToasts(() => props.session);
  const role = useRole(() => props.session, () => [props.memo.memo, props.memo.workspace]);
  return (
    <RelationFocusProvider>
      <HistoryScopeContext value={createHistoryScope(() => props.memo.memo)}>
        <EditMode label={props.label} writable={mayWrite(role())} initial>
          <section class="min-w-0 p-4 border border-dim/40 rounded flex flex-col gap-3"
            aria-label={props.label}
          >
            <h2 class="font-bold text-sm text-dim">{props.label}（{role() ?? "権限なし"}）</h2>
            {props.children}
          </section>
        </EditMode>
      </HistoryScopeContext>
    </RelationFocusProvider>
  );
};

/** What the other user does, each once the server has told them of what it is done to. */
const actsOf = ({ theirs, document, workspace }: Memo, { sentence, topicDetails, added }: Done) => {
  const write = (chunk: TextChunkId, text: string) => () => {
    const chars = charsOf(theirs, chunk);
    const after = chars[Math.floor(chars.length / 2) - 1]?.ref ?? null;
    theirs.submitFlow([{ target: { kind: "textChunk", id: chunk }, kind: "writeText", payload: { piece: { id: PieceId.generate(), text }, after } }]);
  };
  const grant = (role: Role) => () => void theirs.submit({ kind: "access", id: WorkspaceAccess.of(workspace) }, "grant", { user: me, role });
  return [
    { name: "文の途中に入力する", act: write(sentence, "【相手】") },
    { name: "追加されたブロックを消す", act: () => void theirs.submitFlow([Annotate.removeBlock(document, added)]) },
    { name: "新しいトピックに書き込む", act: write(topicDetails, "相手が書いた説明。") },
    { name: "自分を閲覧のみにする", act: grant("viewer") },
    { name: "自分を編集可に戻す", act: grant("editor") },
  ];
};

const Trying = (props: { memo: Memo; confirming: boolean }) => {
  const { mine, theirs, memo } = props.memo;
  const [done, setDone] = createSignal<Done>();
  const releases = [mine, theirs].map((session) => session.retain({ kind: "access", id: WorkspaceAccess.of(props.memo.workspace) }));
  onCleanup(() => releases.forEach((release) => release()));
  const acts = createMemo(() => {
    const current = done();
    return current ? actsOf(props.memo, current) : [];
  });
  onSettled(() => {
    let release = () => {};
    const stop = mine.subscribe(() => {
      const current = done();
      if (!current) return;
      stop();
      release = theirs.retain({ kind: "textChunk", id: current.topicDetails });
    });
    return () => {
      stop();
      release();
    };
  });
  return (
    <>
      <div class="flex flex-wrap items-center gap-2 text-sm"
        role="group"
        aria-label="相手の操作"
      >
        <span class="text-dim">相手が</span>
        <For each={acts()}>
          {({ name, act }) => (
            <StyleDimButton class="text-xs"
              type="button"
              onPointerDown={(event: PointerEvent) => event.preventDefault()}
              onClick={act}
            >{name}</StyleDimButton>
          )}
        </For>
      </div>
      <div class="flex flex-wrap items-center gap-3 text-sm text-dim">
        <label>
          自分の通信の遅れ{" "}
          <select class="px-1 bg-base border border-dim/40 rounded"
            onChange={(event) => mine.setLatency(Number(event.currentTarget.value))}
          >
            <For each={[0, 500, 2000]}>{(ms) => <option value={ms}>{ms} ms</option>}</For>
          </select>
        </label>
        <StyleDimButton class="text-xs"
          type="button"
          onClick={() => mine.setOnline(!mine.online())}
        >
          {mine.online() ? "自分をオフラインにする" : "自分をオンラインに戻す"}
        </StyleDimButton>
        <span>送信待ち {mine.pendingCount()}、却下 {mine.rejections().length}</span>
      </div>
      <div class="grid grid-cols-2 gap-4">
        <SubscriptionProvider session={mine}>
          <UndoStacksProvider session={mine}>
            <Pane session={mine} memo={props.memo} label={me}>
              <UndoScope session={mine} body={memo} confirming={props.confirming}>
                <Doing memo={props.memo} onDone={(next) => setDone(next)} />
                <MemoEditor session={mine} memo={memo} onOpen={() => {}} />
              </UndoScope>
            </Pane>
          </UndoStacksProvider>
        </SubscriptionProvider>
        <SubscriptionProvider session={theirs}>
          <Pane session={theirs} memo={props.memo} label={other}>
            <MemoEditor session={theirs} memo={memo} onOpen={() => {}} />
          </Pane>
        </SubscriptionProvider>
      </div>
    </>
  );
};

/** A memo that two users have open, where what the other does comes at the press of a button. The first has done some already. */
export const UndoWithAnother = () => {
  const [memo, setMemo] = createSignal<Memo>();
  const [confirming, setConfirming] = createSignal(true);
  let left = false;
  const open = async () => {
    const next = await openMemo();
    if (left) return next.close();
    const before = memo();
    setMemo(() => next);
    before?.close();
  };
  onSettled(() => {
    void open();
    return () => {
      left = true;
      memo()?.close();
    };
  });
  return (
    <ToastProvider>
      <KeyGuideProvider>
        <main class="min-h-screen p-4 flex flex-col gap-3">
          <div class="flex flex-wrap items-center gap-4 text-sm">
            <label>
              <input type="checkbox" checked={confirming()} onChange={(event) => setConfirming(event.currentTarget.checked)} />
              {" "}確認してから適用する
            </label>
            <Button class="text-link"
              onApply={() => void open()}
            >最初の状態に戻す</Button>
            <span class="text-dim">「自分」の本文を押してから Ctrl+Z。続けて押すと、さらに前まで戻します</span>
          </div>
          <Show when={memo()} keyed fallback={<p>準備しています</p>}>
            {(current) => <Trying memo={current} confirming={confirming()} />}
          </Show>
          <KeyGuideList class="fixed right-4 bottom-16 z-10" />
        </main>
      </KeyGuideProvider>
    </ToastProvider>
  );
};
