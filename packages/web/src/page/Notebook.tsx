import { createSignal, onSettled, Show } from "solid-js";

import type { ReferentId, WorkspaceId } from "@/core/domain/id";
import { connectClient, type ClientSession } from "@/web/sync/ClientSession";
import { startLocalServer } from "@/web/sync/LocalServer";
import { pageLogger } from "@/web/logger";
import { seedNote, seedRelations } from "@/web/sync/seed";
import { Id } from "@/web/ui/id";
import { LayoutPersistence } from "@/web/ui/layout";
import { NotebookView } from "@/web/ui/notebook/NotebookView";
import { SubscriptionProvider } from "@/web/ui/subscription";
import { ToastProvider } from "@/web/ui/toast/Toasts";

type Started = { session: ClientSession; workspace: WorkspaceId; memo: ReferentId };

/**
 * The notebook, the top page: one client, signed in as A, the owner of the sample workspace, over a server that runs in
 * the page with the same samples as the prototype, starting on the sample memo. The sizes of its columns are saved in
 * `localStorage` under `memo.layout`, by their ids under `notebook`, such as `notebook-lists`. Starting waits until the
 * app runs in the browser, so prerendering the shell starts nothing.
 */
export function Notebook() {
  const [started, setStarted] = createSignal<Started>();
  onSettled(() => {
    const server = startLocalServer();
    const { workspace, memo, stored } = seedNote(server, "A");
    stored.then(() => seedRelations(server, "A", workspace)).catch((error: unknown) => pageLogger.error("Could not store the sample relations: {error}", { error }));
    const session = connectClient(server, "A");
    setStarted({ session, workspace, memo });
    return () => {
      session.disconnect();
      server.stop();
    };
  });
  return (
    <ToastProvider>
      <Show when={started()}>
        {(current) => (
          <SubscriptionProvider session={current().session}>
            <LayoutPersistence storageKey="memo.layout">
              <Id id="notebook">
                <NotebookView session={current().session} workspace={current().workspace} initial={current().memo} />
              </Id>
            </LayoutPersistence>
          </SubscriptionProvider>
        )}
      </Show>
    </ToastProvider>
  );
}
