import { createSignal, For, onSettled, Show } from "solid-js";

import { Actor } from "@/shared/core/es/Actor";
import { connectClient, type ClientSession } from "@/web/sync/ClientSession";
import { localGuestToken } from "@/web/sync/GuestToken";
import { openSample, type Sample } from "@/web/sync/openSample";
import { browserNetwork } from "@/web/sync/Network";
import { signInAsGuest } from "@/web/sync/Server";
import { createWorkerServer, type WorkerServer } from "@/web/sync/WorkerServer";
import { ClientPane } from "@/web/ui/ClientPane";
import { ServerPane } from "@/web/ui/ServerPane";
import { SubscriptionProvider } from "@/web/ui/subscription";
import { ToastProvider } from "@/web/ui/toast/Toasts";

type Demo = Pick<Sample, "workspace" | "chunk"> & { server: WorkerServer };

/**
 * One client pane. Each pane stands for its own browser, so it keeps its guest token under its own key, by its slot:
 * the pane comes back as the same guest when it signs out again.
 */
type Pane = { slot: number; session: ClientSession };

const connectPane = async (server: WorkerServer, slot: number, name: string | undefined): Promise<Pane> => {
  const actor = name === undefined ? await signInAsGuest(server, localGuestToken(`memo.guestToken.${slot}`)) : Actor.user(name);
  return { slot, session: connectClient(server, actor) };
};

/**
 * The prototype, at `#/prototype`: clients editing the same text chunk through the server, A and B to start with, in a
 * sample workspace that the browser keeps under `memo.prototype`. A pane signs in or out by replacing its session with
 * a new one, since what it may read changes; another pane can be added, signed out as a guest. The toasts of every pane
 * show at the bottom right of the screen. Starting the demo waits until the app runs in the browser, so prerendering
 * the shell starts nothing.
 */
export function Prototype() {
  const [demo, setDemo] = createSignal<Demo>();
  const [panes, setPanes] = createSignal<readonly Pane[]>([]);
  let left = false;
  let nextSlot = 2;
  onSettled(() => {
    const server = createWorkerServer(browserNetwork("/api"));
    void openSample(server, "memo.prototype", "A", { B: "editor" }).then(async ({ workspace, chunk }) => {
      const started = await Promise.all([connectPane(server, 0, "A"), connectPane(server, 1, "B")]);
      if (left) {
        for (const pane of started) pane.session.disconnect();
        return;
      }
      setDemo({ server, workspace, chunk });
      setPanes(started);
    });
    return () => {
      left = true;
      for (const pane of panes()) pane.session.disconnect();
    };
  });

  /** Shows `pane` once it is connected, in place of the one of its slot, if any. */
  const show = async (connecting: Promise<Pane>) => {
    const pane = await connecting;
    if (left) {
      pane.session.disconnect();
      return;
    }
    const replaced = panes().find(({ slot }) => slot === pane.slot);
    replaced?.session.disconnect();
    setPanes(replaced ? panes().map((it) => (it === replaced ? pane : it)) : [...panes(), pane]);
  };

  return (
    <ToastProvider>
      <main class="max-w-7xl mx-auto p-4 flex flex-col gap-4">
        <header>
          <div class="flex items-baseline gap-3">
            <h1 class="font-bold text-xl">memo <span class="font-normal text-sm text-dim">prototype</span></h1>
            <a class="text-sm text-link hover:underline"
              href="#/"
            >メモ帳へ</a>
          </div>
          <p class="text-sm text-dim">
            同じテキストチャンクを複数のクライアントで編集します。入力は一呼吸おくかフォーカスを外すと確定し、offline にすると送信と受信が止まります。
          </p>
        </header>
        <Show when={demo()} fallback={<p class="text-sm text-dim">準備しています…</p>}>
          {(current) => (
            <>
              <div class="flex flex-col md:flex-row md:flex-wrap gap-4">
                <For each={panes()}>
                  {(pane) => (
                    <SubscriptionProvider session={pane.session}>
                      <ClientPane session={pane.session} workspace={current().workspace} chunk={current().chunk}
                        onSignAs={(name) => void show(connectPane(current().server, pane.slot, name))}
                      />
                    </SubscriptionProvider>
                  )}
                </For>
              </div>
              <button class="self-start px-2 py-0.5 border border-dim/40 rounded text-sm text-dim hover:text-main"
                type="button"
                onClick={() => void show(connectPane(current().server, nextSlot++, undefined))}
              >
                クライアントを追加
              </button>
              <ServerPane server={current().server} />
            </>
          )}
        </Show>
      </main>
    </ToastProvider>
  );
}
