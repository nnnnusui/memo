import { createSignal, For, onSettled, Show, untrack } from "solid-js";

import { WorkspaceAccess } from "@/core/authz/Access";
import { Details, PieceId, type BlockId, type DocumentId, type TextChunkId } from "@/core/domain/id";
import type { DocumentState } from "@/core/domain/model/Document";
import type { Target } from "@/shared/core/es/runtime/Command";
import { Annotate, type Step } from "@/web/notes/Annotate";
import type { Direction } from "@/web/notes/UndoPlan";
import type { ClientSession } from "@/web/sync/ClientSession";

import { MemoEditor } from "../notebook/MemoEditor";
import { SubscriptionProvider } from "../subscription";
import { ToastProvider } from "../toast/Toasts";
import { UndoScope, UndoStacksProvider } from ".";
import { useUndo } from "./UndoContext";
import { charsOf, Doing, openMemo, Pane, type Done, type Memo } from "./undoScene";

type Scene = { memo: Memo; done: Done; undo: NonNullable<ReturnType<typeof useUndo>> };

const until = async (holds: () => boolean) => {
  for (let tries = 0; !holds(); tries++) {
    if (tries > 400) throw new Error("The state was not reached");
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
  }
};

const open = async ({ undo }: Scene, direction: Direction, count: number) => {
  for (let each = 1; each <= count; each++) {
    await until(() => undo.flows.plan(direction, each).operations.length === each);
    undo.go(direction);
  }
};

const writing = (chunk: TextChunkId, text: string, after: unknown = null): Step =>
  ({ target: { kind: "textChunk", id: chunk }, kind: "writeText", payload: { piece: { id: PieceId.generate(), text }, after } });

const blocksIn = (session: ClientSession, document: DocumentId) =>
  (session.view({ kind: "document", id: document }) as DocumentState | undefined)?.blocks ?? [];

/** The other user acts once what it is done to has reached them. */
const other = async ({ memo: { theirs } }: Scene, targets: readonly Target[], act: () => readonly Step[]) => {
  for (const target of targets) theirs.retain(target);
  await until(() => targets.every((target) => theirs.view(target) !== undefined));
  theirs.submitFlow(act());
};

const otherWrites = async (scene: Scene) => {
  const { sentence } = scene.done;
  const chars = () => charsOf(scene.memo.theirs, sentence);
  await until(() => {
    scene.memo.theirs.retain({ kind: "textChunk", id: sentence })();
    return chars().length > 0;
  });
  await other(scene, [{ kind: "textChunk", id: sentence }], () => [writing(sentence, "【相手】", chars()[4]!.ref)]);
};

const otherRemoves = (scene: Scene, document: DocumentId, block: BlockId) =>
  other(scene, [{ kind: "document", id: document }], () => [Annotate.removeBlock(document, block)]);

const inSection = ["セクションの最初の段落。", "セクションの次の段落。"] as const;

/** With two texts in it, each an operation of its own after that of the section. */
const addSection = async ({ memo: { mine, document }, done, undo }: Scene) => {
  const added = Annotate.newSection(document, done.added);
  const own = Details.of(added.section);
  undo.flows.submitFlow([...added.steps, writing(added.chunk, inSection[0])]);
  await until(() => blocksIn(mine, own).length > 0);
  const second = Annotate.newTextBlock(own, blocksIn(mine, own)[0]!.id);
  undo.flows.submitFlow([...second.steps, writing(second.chunk, inSection[1])]);
  return { ...added, document: own, second: second.block };
};

type State = { name: string; told: string | RegExp; marked?: readonly string[]; arrange: (scene: Scene) => Promise<void> };

/** `told` is what the bar has once the state is reached, and `marked` are texts that are then marked whole. */
export const states: readonly State[] = [
  { name: "undo を 1 件", told: "1 件の操作を取り消す", arrange: (scene) => open(scene, "back", 1) },
  { name: "undo を続けて 3 件", told: "3 件の操作を取り消す", arrange: (scene) => open(scene, "back", 3) },
  { name: "undo をすべて（次のキーヒントなし）", told: "4 件の操作を取り消す", arrange: (scene) => open(scene, "back", 4) },
  {
    name: "redo を 1 件", told: "1 件の操作を復元する",
    arrange: async (scene) => {
      await until(() => scene.undo.flows.plan("back", 3).operations.length === 3);
      scene.undo.flows.apply("back", 3);
      await open(scene, "forward", 1);
    },
  },
  {
    name: "redo を続けて 3 件", told: "3 件の操作を復元する",
    arrange: async (scene) => {
      await until(() => scene.undo.flows.plan("back", 4).operations.length === 4);
      scene.undo.flows.apply("back", 4);
      await open(scene, "forward", 3);
    },
  },
  {
    name: "確認中にほかの変更が入った", told: "確認中に入ったほかの変更があります",
    arrange: async (scene) => {
      await open(scene, "back", 3);
      await otherWrites(scene);
      await otherRemoves(scene, scene.memo.document, scene.done.added);
    },
  },
  {
    name: "セクション内のテキストを取り消す", told: "1 件の操作を取り消す",
    arrange: async (scene) => {
      await addSection(scene);
      await open(scene, "back", 1);
    },
  },
  {
    name: "セクションの追加を取り消す", told: "2 件の操作を取り消す", marked: inSection,
    arrange: async (scene) => {
      await addSection(scene);
      await open(scene, "back", 2);
    },
  },
  {
    name: "セクションの削除を取り消す", told: "1 件の操作を取り消す", marked: inSection,
    arrange: async (scene) => {
      const { embed } = await addSection(scene);
      scene.undo.flows.submitFlow([Annotate.removeBlock(scene.memo.document, embed)]);
      await open(scene, "back", 1);
    },
  },
  {
    name: "確認中にセクション内へほかの変更が入った", told: "確認中に入ったほかの変更があります",
    arrange: async (scene) => {
      const { document, second } = await addSection(scene);
      scene.undo.flows.submitFlow([writing(scene.done.sentence, "先頭に。")]);
      await open(scene, "back", 1);
      await until(() => scene.memo.mine.pendingCount() === 0);
      await otherRemoves(scene, document, second);
      const added = Annotate.newTextBlock(document, null);
      await other(scene, [], () => [...added.steps, writing(added.chunk, "相手が足した段落。")]);
    },
  },
  {
    name: "確認中にセクションごと消された", told: "確認中に入ったほかの変更があります", marked: inSection,
    arrange: async (scene) => {
      const { embed } = await addSection(scene);
      scene.undo.flows.submitFlow([writing(scene.done.sentence, "先頭に。")]);
      await open(scene, "back", 1);
      await until(() => scene.memo.mine.pendingCount() === 0);
      await otherRemoves(scene, scene.memo.document, embed);
    },
  },
  {
    name: "本文の外への影響がある", told: /本文の外: 参照先/,
    arrange: async (scene) => {
      scene.undo.flows.submitFlow(Annotate.newRelation("関係", scene.memo.workspace).steps);
      await open(scene, "back", 1);
    },
  },
  {
    name: "取り消す操作がなくなった", told: "取り消す操作がなくなりました",
    arrange: async (scene) => {
      const { memo: { document }, undo } = scene;
      const { block, steps } = Annotate.newTextBlock(document, scene.done.added);
      undo.flows.submitFlow(steps);
      await open(scene, "back", 1);
      await until(() => scene.memo.mine.pendingCount() === 0);
      await otherRemoves(scene, document, block);
    },
  },
  {
    name: "編集する権限がなくなった", told: "編集する権限がなくなったため、適用できません",
    arrange: async (scene) => {
      await open(scene, "back", 1);
      await until(() => scene.memo.mine.pendingCount() === 0);
      scene.memo.theirs.submit({ kind: "access", id: WorkspaceAccess.of(scene.memo.workspace) }, "grant", { user: "自分", role: "viewer" });
    },
  },
];

const Arranging = (props: { memo: Memo; state: State; onReached: () => void }) => {
  const undo = useUndo();
  const arrange = async (done: Done) => {
    if (undo) await props.state.arrange({ memo: props.memo, done, undo });
    props.onReached();
  };
  return <Doing memo={props.memo} onDone={(done) => void arrange(done)} />;
};

const Shown = (props: { state: State; onReached: () => void }) => {
  const [memo, setMemo] = createSignal<Memo>();
  onSettled(() => {
    let left = false;
    void openMemo().then((next) => (left ? next.close() : setMemo(() => next)));
    return () => {
      left = true;
      untrack(memo)?.close();
    };
  });
  return (
    <Show when={memo()} keyed fallback={<p>準備しています</p>}>
      {(current) => (
        <SubscriptionProvider session={current.mine}>
          <UndoStacksProvider session={current.mine}>
            <Pane session={current.mine} memo={current} label={props.state.name}>
              <UndoScope session={current.mine} body={current.memo}>
                <Arranging memo={current} state={props.state} onReached={() => props.onReached()} />
                <MemoEditor session={current.mine} memo={current.memo} onOpen={() => {}} />
              </UndoScope>
            </Pane>
          </UndoStacksProvider>
        </SubscriptionProvider>
      )}
    </Show>
  );
};

/** Each state of an open plan in a memo of its own. */
export const UndoStates = () => {
  let reached = 0;
  // Each plan scrolls to what it changes as it opens.
  const onReached = () => {
    reached += 1;
    if (reached === states.length) setTimeout(() => window.scrollTo(0, 0), 200);
  };
  return (
    <ToastProvider>
      <main class="p-4 grid items-start grid-cols-2 gap-4">
        <For each={states}>{(state) => <Shown state={state} onReached={onReached} />}</For>
      </main>
    </ToastProvider>
  );
};
