import { createSignal, For, Show } from "solid-js";

import type { Login } from "@/web/sync/Account";

const providers = [{ login: "google", name: "Google" }, { login: "github", name: "GitHub" }] as const;

/**
 * The page of someone who is not signed in: the ways to sign in that the server offers, under `notice`, what they are to
 * know first. A provider is reached by leaving the page, and comes back to it.
 */
export function LoginView(props: { logins: readonly Login[]; notice?: string | undefined; onName: (name: string) => void }) {
  const [name, setName] = createSignal("");
  return (
    <main class="h-screen flex flex-col justify-center items-center gap-6">
      <h1 class="font-bold text-2xl">memo</h1>
      <Show when={props.notice}>
        {(notice) => (
          <p class="text-sm text-accent"
            role="status"
          >{notice()}</p>
        )}
      </Show>
      <For each={providers.filter(({ login }) => props.logins.includes(login))}>
        {({ login, name }) => (
          <a class="px-4 py-2 hover:bg-link/10 border border-link/60 rounded text-link"
            href={`/api/login/${login}`}
          >{name} でサインイン</a>
        )}
      </For>
      <Show when={props.logins.includes("development")}>
        <form class="flex items-center gap-2 text-sm"
          aria-label="開発用のサインイン"
          onSubmit={(event) => {
            event.preventDefault();
            if (name().trim() !== "") props.onName(name().trim());
          }}
        >
          <input class="w-40 px-2 py-1 bg-base border border-dim/40 rounded"
            aria-label="名前"
            placeholder="名前（開発用）"
            maxlength={100}
            value={name()}
            onInput={(event) => setName(event.currentTarget.value)}
          />
          <button class="px-2 py-1 border border-dim/40 rounded text-dim hover:text-main"
            type="submit"
          >サインイン</button>
        </form>
      </Show>
      <Show when={props.logins.length === 0}>
        <p class="text-sm text-dim">サインインの方法がサーバーに設定されていません</p>
      </Show>
    </main>
  );
}
