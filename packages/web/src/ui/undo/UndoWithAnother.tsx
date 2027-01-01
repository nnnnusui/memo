import { createMemo, createSignal, For, onCleanup, onSettled, Show } from "solid-js";

import { WorkspaceAccess } from "@/core/authz/Access";
import type { Role } from "@/core/authz/Role";
import { PieceId, type TextChunkId } from "@/core/domain/id";
import { Annotate } from "@/web/notes/Annotate";

import { Button } from "../Button";
import { KeyGuideProvider } from "../keyGuide";
import { KeyGuideList } from "../keyGuide/KeyGuideList";
import { MemoEditor } from "../notebook/MemoEditor";
import { StyleDimButton } from "../style/StyleDimButton";
import { SubscriptionProvider } from "../subscription";
import { ToastProvider } from "../toast/Toasts";
import { UndoButtons, UndoScope, UndoStacksProvider } from ".";
import { charsOf, Doing, me, openMemo, other, Pane, type Done, type Memo } from "./undoScene";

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

const Trying = (props: { memo: Memo }) => {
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
              <div class="flex gap-1"><UndoButtons body={memo} /></div>
              <UndoScope session={mine} body={memo}>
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
            <Button class="text-link"
              onApply={() => void open()}
            >最初の状態に戻す</Button>
            <span class="text-dim">「自分」の本文を押してから Ctrl+Z。続けて押すと、さらに前まで戻します</span>
          </div>
          <Show when={memo()} keyed fallback={<p>準備しています</p>}>
            {(current) => <Trying memo={current} />}
          </Show>
          <KeyGuideList class="fixed right-4 bottom-16 z-10" />
        </main>
      </KeyGuideProvider>
    </ToastProvider>
  );
};
