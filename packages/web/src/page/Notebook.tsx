import { createEffect, createMemo, createSignal, Match, onCleanup, onSettled, Show, Switch } from "solid-js";

import { WorkspaceAccess } from "@/core/authz/Access";
import { WorkspaceId } from "@/core/domain/id";
import { Actor } from "@/shared/core/es/Actor";
import { syncLogger } from "@/web/logger";
import { createAccount, type Account, type Login, type User } from "@/web/sync/Account";
import { connectClient } from "@/web/sync/ClientSession";
import { followSession } from "@/web/sync/followSession";
import { browserNetwork } from "@/web/sync/Network";
import { seedNote, seedRelations } from "@/web/sync/seed";
import { createWorkerServer } from "@/web/sync/WorkerServer";
import { Workspaces } from "@/web/sync/Workspaces";
import { AccountMenu } from "@/web/ui/account/AccountMenu";
import { LoginView } from "@/web/ui/account/LoginView";
import { WorkspaceMenu } from "@/web/ui/account/WorkspaceMenu";
import { Id } from "@/web/ui/id";
import { LayoutPersistence } from "@/web/ui/layout";
import { NotebookView } from "@/web/ui/notebook/NotebookView";
import { useReadFailureToast } from "@/web/ui/ReadFailure";
import { SubscriptionProvider, useSubscriptions, useWatch } from "@/web/ui/subscription";
import { ToastProvider } from "@/web/ui/toast/Toasts";
import { clearUndoStorage, createUndoStorage, UndoStacksProvider } from "@/web/ui/undo";

type Shown = { kind: "signedIn"; user: User } | { kind: "signedOut"; logins: Login[]; notice?: string | undefined };

/**
 * Takes `?login=failed`, which a login that did not succeed comes back with, off the URL, and answers whether it was
 * there.
 */
const takeLoginFailure = (): boolean => {
  const url = new URL(window.location.href);
  if (url.searchParams.get("login") !== "failed") return false;
  url.searchParams.delete("login");
  window.history.replaceState(null, "", url);
  return true;
};

const Preparing = () => <p class="p-4 text-sm text-dim">準備しています…</p>;

/** Asks who is signed in only once the app runs in the browser, so that prerendering the shell starts nothing. */
export function Notebook() {
  const account = createAccount(browserNetwork("/api"));
  const [shown, setShown] = createSignal<Shown>();
  let left = false;
  const refresh = async (notice?: string) => {
    const { user, logins } = await account.load();
    if (!left) setShown(user ? { kind: "signedIn", user } : { kind: "signedOut", logins, notice });
  };
  onSettled(() => {
    void refresh(takeLoginFailure() ? "サインインできませんでした。もう一度お試しください。" : undefined);
    return () => {
      left = true;
    };
  });
  const signedIn = () => {
    const current = shown();
    return current?.kind === "signedIn" ? current.user : undefined;
  };
  const signedOut = () => {
    const current = shown();
    return current?.kind === "signedOut" ? current : undefined;
  };
  return (
    <ToastProvider>
      <Switch fallback={<Preparing />}>
        <Match when={signedIn()} keyed>
          {(user) => (
            <SignedIn account={account}
              user={user}
              onSignOut={() => void account.signOut().then(() => {
                clearUndoStorage(() => sessionStorage, user.id);
                return refresh();
              })}
              onEnded={() => void refresh("サインインが終了しました。")}
            />
          )}
        </Match>
        <Match when={signedOut()}>
          {(current) => (
            <LoginView logins={current().logins} notice={current().notice} onName={(name) => void account.signInByName(name).then(() => refresh())} />
          )}
        </Match>
      </Switch>
    </ToastProvider>
  );
}

type SignedInProps = { account: Account; user: User; onSignOut: () => void; onEnded: () => void };

function SignedIn(props: SignedInProps) {
  const { id } = props.user;
  let left = false;
  const server = createWorkerServer(browserNetwork("/api"), { user: id, onEnded: () => { if (!left) props.onEnded(); } });
  const session = followSession(connectClient(server, Actor.user(id)));
  onCleanup(() => {
    left = true;
    session.disconnect();
  });
  /** Resolves once the samples are all stored. */
  const storeSamples = async (): Promise<WorkspaceId> => {
    const { workspace, stored } = seedNote(server, id);
    await stored;
    await seedRelations(server, id, workspace);
    return workspace;
  };
  return (
    <SubscriptionProvider session={session}>
      <UndoStacksProvider session={session} storage={createUndoStorage(() => sessionStorage, id)}>
        <OpenWorkspace {...props} storeSamples={storeSamples} />
      </UndoStacksProvider>
    </SubscriptionProvider>
  );
}

function OpenWorkspace(props: SignedInProps & { storeSamples: () => Promise<WorkspaceId> }) {
  const session = useSubscriptions();
  const { id } = props.user;
  useReadFailureToast(() => session, () => "読み込みの失敗");
  const accesses = useWatch(() => ({ kind: "workspacesOf", user: id }));
  // One made here is shown before the server lists it.
  const [made, setMade] = createSignal<readonly WorkspaceId[]>([]);
  const [chosen, setChosen] = createSignal<WorkspaceId>();
  const workspaces = createMemo(() => {
    const listed = (accesses() ?? []).map(WorkspaceAccess.workspaceOf).filter((each) => each !== undefined);
    return [...listed, ...made().filter((each) => !listed.includes(each))];
  });
  // Listed before its samples are all there, it is shown after them, so that what the user writes does not wait for them.
  const lacking = createMemo<boolean>((before) => before === true || (accesses() !== undefined && workspaces().length === 0));
  const [stored, setStored] = createSignal(false);
  const storing = () => lacking() && !stored();
  const last = Workspaces.last(id);
  const current = createMemo(() => (accesses() === undefined || storing() ? undefined : Workspaces.pick(workspaces(), chosen(), last)));
  createEffect(current, (workspace) => {
    if (workspace) Workspaces.keep(id, workspace);
  });

  const storeSamples = async () => {
    try {
      const workspace = await props.storeSamples();
      setMade((before) => [...before, workspace]);
    } catch (error) {
      syncLogger.warn("The samples could not be stored: {error}", { error });
    }
    setStored(true);
  };
  createEffect(lacking, (samplesNeeded) => {
    if (samplesNeeded) void storeSamples();
  });
  const create = (name: string) => {
    const workspace = WorkspaceId.generate();
    session.submit({ kind: "workspace", id: workspace }, "create", { id: workspace, name });
    setMade((before) => [...before, workspace]);
    setChosen(workspace);
  };

  return (
    <Show when={current()} keyed fallback={<Preparing />}>
      {(workspace) => (
        <LayoutPersistence storageKey="memo.layout">
          <Id id="notebook">
            <NotebookView session={session}
              workspace={workspace}
              menus={(
                <>
                  <WorkspaceMenu session={session} workspaces={workspaces()} current={workspace} onOpen={setChosen} onCreate={create} />
                  <AccountMenu account={props.account} user={props.user} onSignOut={props.onSignOut} />
                </>
              )}
            />
          </Id>
        </LayoutPersistence>
      )}
    </Show>
  );
}
