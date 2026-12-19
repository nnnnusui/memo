import { createSignal, For, onSettled, Show } from "solid-js";

import type { SectionId, WorkspaceId } from "@/core/domain/id";
import { startLocalServer, type LocalServer } from "@/web/sync/LocalServer";
import { pageLogger } from "@/web/logger";
import { seedNote, seedRelations } from "@/web/sync/seed";
import { connectClient, type ClientSession } from "@/web/sync/ClientSession";
import { localGuestToken } from "@/web/sync/GuestToken";
import { ClientPane } from "@/web/ui/ClientPane";
import { ServerPane } from "@/web/ui/ServerPane";
import { SubscriptionProvider } from "@/web/ui/subscription";
import { ToastProvider } from "@/web/ui/toast/Toasts";

type Demo = { server: LocalServer; workspace: WorkspaceId; section: SectionId };

/**
 * One client pane. Each pane stands for its own browser, so it keeps its guest token under its own key, by its slot:
 * the pane comes back as the same guest when it signs out again.
 */
type Pane = { slot: number; session: ClientSession };

const connectPane = (server: LocalServer, slot: number, name: string | undefined): Pane => ({
  slot,
  session: connectClient(server, name, { guestToken: localGuestToken(`memo.guestToken.${slot}`) }),
});

/** Starts the in-page server with a sample note, and sample relations after it. */
const startDemo = (): Demo => {
  const server = startLocalServer();
  const { workspace, section, stored } = seedNote(server, "A", { B: "editor" });
  stored.then(() => seedRelations(server, "A", workspace)).catch((error: unknown) => pageLogger.error("Could not store the sample relations: {error}", { error }));
  return { server, workspace, section };
};

/**
 * The prototype, at `#/prototype`: clients editing the same section through a server that runs in the page, A and B to start with.
 * A pane signs in or out by replacing its session with a new one, since what it may read changes; another pane can
 * be added, signed out as a guest. The toasts of every pane show at the bottom right of the screen. Starting the demo waits until the app runs in the browser, so prerendering the shell starts
 * nothing.
 */
export function Prototype() {
  const [demo, setDemo] = createSignal<Demo>();
  const [panes, setPanes] = createSignal<readonly Pane[]>([]);
  onSettled(() => {
    const started = startDemo();
    setDemo(started);
    setPanes([connectPane(started.server, 0, "A"), connectPane(started.server, 1, "B")]);
    return () => {
      for (const pane of panes()) pane.session.disconnect();
      started.server.stop();
    };
  });

  /** Replaces the session of `pane` with a new one as `name`, or as its guest when `name` is `undefined`. */
  const signAs = (server: LocalServer, pane: Pane, name: string | undefined) => {
    pane.session.disconnect();
    const next = connectPane(server, pane.slot, name);
    setPanes(panes().map((it) => (it === pane ? next : it)));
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
            同じ section を複数のクライアントで編集します。入力は一呼吸おくかフォーカスを外すと確定し、offline にすると送信と受信が止まります。
          </p>
        </header>
        <Show when={demo()}>
          {(current) => (
            <>
              <div class="flex flex-col md:flex-row md:flex-wrap gap-4">
                <For each={panes()}>
                  {(pane) => (
                    <SubscriptionProvider session={pane.session}>
                      <ClientPane session={pane.session} workspace={current().workspace} section={current().section}
                        onSignAs={(name) => signAs(current().server, pane, name)}
                      />
                    </SubscriptionProvider>
                  )}
                </For>
              </div>
              <button class="self-start px-2 py-0.5 border border-dim/40 rounded text-sm text-dim hover:text-main"
                type="button"
                onClick={() => setPanes([...panes(), connectPane(current().server, panes().length, undefined)])}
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
