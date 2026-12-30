import { createSignal, For, onSettled, Show } from "solid-js";

import type { Account, SessionInfo, User } from "@/web/sync/Account";
import { describeBrowser } from "@/web/sync/describeBrowser";

import { HeaderMenu } from "./HeaderMenu";
import { IconButton } from "../IconButton";
import { Button } from "@/web/ui/Button";
import { StyleIconButton } from "@/web/ui/style/StyleIconButton";
import { copyIcon } from "../icon/names";

const button = "self-center px-2 py-0.5 border border-dim/40 rounded text-sm text-dim hover:text-main whitespace-nowrap";
const wide = "self-start px-2 py-0.5 border border-dim/40 rounded text-sm text-dim hover:text-main whitespace-nowrap";

const dateOf = (time: number) => new Date(time).toLocaleDateString("ja-JP");

export function AccountMenu(props: { account: Account; user: User; onSignOut: () => void }) {
  return (
    <HeaderMenu label="アカウント" button={props.user.name || "アカウント"}>
      {() => (
        <div class="flex flex-col gap-4">
          <section class="flex flex-col gap-1">
            <h2 class="font-bold">{props.user.name || "名前なし"}</h2>
            <p class="text-xs text-dim">ワークスペースの権限を付与してもらうには、この ID を相手に伝えてください</p>
            <div class="flex items-center gap-2">
              <code class="select-all text-xs"
                data-testid="user-id"
              >{props.user.id}</code>
              <IconButton as={[StyleIconButton, Button]}
                icon={copyIcon}
                label="コピー"
                onApply={() => void navigator.clipboard.writeText(props.user.id)}
              />
            </div>
          </section>
          <Sessions account={props.account} />
          <button class={wide}
            type="button"
            onClick={() => props.onSignOut()}
          >サインアウト</button>
        </div>
      )}
    </HeaderMenu>
  );
}

/** As of when this is shown and after each change made here. */
function Sessions(props: { account: Account }) {
  const [sessions, setSessions] = createSignal<readonly SessionInfo[]>([]);
  const load = async () => setSessions(await props.account.sessions());
  onSettled(() => void load());
  const others = () => sessions().filter(({ current }) => !current).map(({ id }) => id);
  const end = (ids: readonly string[]) => void props.account.end(ids).then(load);
  return (
    <section class="flex flex-col gap-1"
      aria-label="サインイン中の端末"
    >
      <h3 class="font-bold text-sm text-dim">サインイン中の端末</h3>
      <ul class="flex flex-col gap-1 text-sm">
        <For each={sessions()}>
          {(session) => (
            <li class="flex items-center gap-3">
              <span class="flex-1">{describeBrowser(session.browser)}</span>
              <span class="text-xs text-dim">
                {session.current ? "この端末" : `最終利用 ${dateOf(session.used)}`}
              </span>
              <Show when={!session.current}>
                <button class={button}
                  type="button"
                  onClick={() => end([session.id])}
                >サインアウトさせる</button>
              </Show>
            </li>
          )}
        </For>
      </ul>
      <Show when={others().length > 1}>
        <button class={wide}
          type="button"
          onClick={() => end(others())}
        >ほかの端末をすべてサインアウトさせる</button>
      </Show>
    </section>
  );
}
