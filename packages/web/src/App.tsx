import { createSignal, For, onSettled, Show } from "solid-js";

import type { SectionId, WorkspaceId } from "@/core/domain/id";
import { startLocalServer, type LocalServer } from "@/web/sync/LocalServer";
import { seedNote } from "@/web/sync/seed";
import { connectClient, type ClientSession } from "@/web/sync/ClientSession";
import { ClientPane } from "@/web/ui/ClientPane";
import { ServerPane } from "@/web/ui/ServerPane";
import { SubscriptionProvider } from "@/web/ui/subscription";
import "./App.css";

type Demo = { server: LocalServer; workspace: WorkspaceId; section: SectionId; clients: ClientSession[] };

/** Starts the in-page server with a sample note, and connects two clients to it. */
const startDemo = (): Demo => {
  const server = startLocalServer();
  const { workspace, section, stored } = seedNote(server, "A", { B: "editor" });
  stored.catch((error: unknown) => console.error(error));
  return { server, workspace, section, clients: [connectClient(server, "A"), connectClient(server, "B")] };
};

/**
 * The prototype: two clients editing the same section through a server that runs in the page. Starting the demo
 * waits until the app runs in the browser, so prerendering the shell starts nothing.
 */
export default function App() {
  const [demo, setDemo] = createSignal<Demo>();
  onSettled(() => {
    const started = startDemo();
    setDemo(started);
    return () => {
      for (const client of started.clients) client.disconnect();
      started.server.stop();
    };
  });

  return (
    <main class="mx-auto flex max-w-7xl flex-col gap-4 p-4">
      <header>
        <h1 class="text-xl font-bold">memo <span class="text-sm font-normal text-dim">prototype</span></h1>
        <p class="text-sm text-dim">
          同じ section を 2 つのクライアントで編集します。入力は一呼吸おくかフォーカスを外すと確定し、offline にすると送信と受信が止まります。
        </p>
      </header>
      <Show when={demo()}>
        {(current) => (
          <>
            <div class="flex flex-col gap-4 md:flex-row">
              <For each={current().clients}>
                {(client) => (
                  <SubscriptionProvider session={client}>
                    <ClientPane session={client} workspace={current().workspace} section={current().section} />
                  </SubscriptionProvider>
                )}
              </For>
            </div>
            <ServerPane server={current().server} />
          </>
        )}
      </Show>
    </main>
  );
}
