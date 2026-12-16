import { createSignal, For, onSettled, Show } from "solid-js";

import type { SectionId, WorkspaceId } from "@/core/domain/id";
import { startLocalServer, type LocalServer } from "@/web/sync/LocalServer";
import { seedNote } from "@/web/sync/seed";
import { connectClient, type ClientSession } from "@/web/sync/ClientSession";
import { ClientPane } from "@/web/ui/ClientPane";
import { ServerPane } from "@/web/ui/ServerPane";
import { SubscriptionProvider } from "@/web/ui/subscription";
import "./App.css";

type Demo = { server: LocalServer; workspace: WorkspaceId; section: SectionId };

/** Starts the in-page server with a sample note. */
const startDemo = (): Demo => {
  const server = startLocalServer();
  const { workspace, section, stored } = seedNote(server, "A", { B: "editor" });
  stored.catch((error: unknown) => console.error(error));
  return { server, workspace, section };
};

/**
 * The prototype: clients editing the same section through a server that runs in the page, A and B to start with.
 * A pane signs in or out by replacing its session with a new one, since what it may read changes; another pane can
 * be added, signed out. Starting the demo waits until the app runs in the browser, so prerendering the shell starts
 * nothing.
 */
export default function App() {
  const [demo, setDemo] = createSignal<Demo>();
  const [clients, setClients] = createSignal<readonly ClientSession[]>([]);
  onSettled(() => {
    const started = startDemo();
    setDemo(started);
    setClients([connectClient(started.server, "A"), connectClient(started.server, "B")]);
    return () => {
      for (const client of clients()) client.disconnect();
      started.server.stop();
    };
  });

  /** Replaces `client` with a new session as `name`, or signed out when `name` is `undefined`. */
  const signAs = (server: LocalServer, client: ClientSession, name: string | undefined) => {
    client.disconnect();
    const next = connectClient(server, name);
    setClients(clients().map((it) => (it === client ? next : it)));
  };

  return (
    <main class="mx-auto flex max-w-7xl flex-col gap-4 p-4">
      <header>
        <h1 class="text-xl font-bold">memo <span class="text-sm font-normal text-dim">prototype</span></h1>
        <p class="text-sm text-dim">
          同じ section を複数のクライアントで編集します。入力は一呼吸おくかフォーカスを外すと確定し、offline にすると送信と受信が止まります。
        </p>
      </header>
      <Show when={demo()}>
        {(current) => (
          <>
            <div class="flex flex-col gap-4 md:flex-row md:flex-wrap">
              <For each={clients()}>
                {(client) => (
                  <SubscriptionProvider session={client}>
                    <ClientPane session={client} workspace={current().workspace} section={current().section}
                      onSignAs={(name) => signAs(current().server, client, name)}
                    />
                  </SubscriptionProvider>
                )}
              </For>
            </div>
            <button type="button" class="self-start rounded border border-dim/40 px-2 py-0.5 text-sm text-dim hover:text-main"
              onClick={() => setClients([...clients(), connectClient(current().server, undefined)])}
            >
              クライアントを追加
            </button>
            <ServerPane server={current().server} />
          </>
        )}
      </Show>
    </main>
  );
}
