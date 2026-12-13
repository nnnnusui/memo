import { createSignal, For, onSettled, Show } from "solid-js";

import type { SectionId } from "@/domain/id";
import { startLocalServer, type LocalServer } from "@/web/sync/LocalServer";
import { seedNote } from "@/web/sync/seed";
import { connectWorkspace, type Workspace } from "@/web/sync/Workspace";
import { ClientPane } from "@/web/ui/ClientPane";
import { ServerPane } from "@/web/ui/ServerPane";
import "./App.css";

type Session = { server: LocalServer; section: SectionId; clients: Workspace[] };

/** Starts the in-page server with a sample note, and connects two clients to it. */
const startSession = (): Session => {
  const server = startLocalServer();
  const { section, stored } = seedNote(server);
  stored.catch((error: unknown) => console.error(error));
  return { server, section, clients: [connectWorkspace(server, "A"), connectWorkspace(server, "B")] };
};

/**
 * The prototype: two clients editing the same section through a server that runs in the page. Starting the session
 * waits until the app runs in the browser, so prerendering the shell starts nothing.
 */
export default function App() {
  const [session, setSession] = createSignal<Session>();
  onSettled(() => {
    const started = startSession();
    setSession(started);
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
      <Show when={session()}>
        {(current) => (
          <>
            <div class="flex flex-col gap-4 md:flex-row">
              <For each={current().clients}>
                {(client) => <ClientPane workspace={client} section={current().section} />}
              </For>
            </div>
            <ServerPane server={current().server} />
          </>
        )}
      </Show>
    </main>
  );
}
