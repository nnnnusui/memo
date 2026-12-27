import { createSignal, onSettled, Show } from "solid-js";

import type { ReferentId, WorkspaceId } from "@/core/domain/id";
import { Actor } from "@/shared/core/es/Actor";
import { connectClient, type ClientSession } from "@/web/sync/ClientSession";
import { openSample } from "@/web/sync/openSample";
import { browserNetwork, createWorkerServer } from "@/web/sync/WorkerServer";
import { Id } from "@/web/ui/id";
import { LayoutPersistence } from "@/web/ui/layout";
import { NotebookView } from "@/web/ui/notebook/NotebookView";
import { SubscriptionProvider } from "@/web/ui/subscription";
import { ToastProvider } from "@/web/ui/toast/Toasts";

type Started = { session: ClientSession; workspace: WorkspaceId; memo: ReferentId };

/**
 * The notebook, the top page: one client, signed in as A, the owner of a sample workspace that the browser keeps under
 * `memo.notebook`, with the same samples as the prototype, starting on the sample memo. The sizes of its columns are saved in
 * `localStorage` under `memo.layout`, by their ids under `notebook`, such as `notebook-lists`. Starting waits until the
 * app runs in the browser, so prerendering the shell starts nothing.
 */
export function Notebook() {
  const [started, setStarted] = createSignal<Started>();
  onSettled(() => {
    const server = createWorkerServer(browserNetwork("/api"));
    let left = false;
    void openSample(server, "memo.notebook", "A").then(({ workspace, memo }) => {
      if (!left) setStarted({ session: connectClient(server, Actor.user("A")), workspace, memo });
    });
    return () => {
      left = true;
      started()?.session.disconnect();
    };
  });
  return (
    <ToastProvider>
      <Show when={started()} fallback={<p class="p-4 text-sm text-dim">準備しています…</p>}>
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
