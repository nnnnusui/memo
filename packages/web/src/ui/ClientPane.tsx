import { createMemo, createSignal, For, Show } from "solid-js";

import type { ReferentId, SectionId, WorkspaceId } from "@/core/domain/id";
import type { SectionState } from "@/core/domain/section/Section";
import type { Target } from "@/shared/core/es/runtime/Command";
import { createRevision } from "@/web/fn/createRevision";
import { Grants } from "@/web/notes/Grants";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { AccessPanel } from "./AccessPanel";
import { ReferentDetail } from "./ReferentDetail";
import { SectionView } from "./SectionView";
import { useAggregate, useAggregates, useWatch } from "./subscription";

const latencies = [0, 300, 1500];

/** A short reason for a rejected command, such as `needs editor` or `lastOwner`. */
const describeRejection = (error: unknown): string => {
  const { kind, reason, error: cause } = (error ?? {}) as {
    kind?: string;
    reason?: { kind?: string; role?: string };
    error?: { kind?: string };
  };
  if (kind === "rejected" && cause?.kind) return cause.kind;
  if (kind !== "forbidden") return kind ?? "rejected";
  return reason?.kind === "needsRole" ? `needs ${reason.role}` : `forbidden: ${reason?.kind ?? "?"}`;
};

/**
 * One client: its connection controls, its role on the section, the section to edit and annotate, its referents, the
 * detail view of the referent opened from the list or from a tooltip, and the settings of the roles. An owner sets
 * the roles of the others there, as switching who is signed in would. It reads what it shows, inside a
 * `SubscriptionProvider` of its session. Signing in or out is asked of the owner of the session, which replaces it.
 */
export function ClientPane(props: {
  session: ClientSession;
  workspace: WorkspaceId;
  section: SectionId;
  /** Signs the pane in as `name`, or out when `name` is `undefined`. */
  onSignAs: (name: string | undefined) => void;
}) {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const [signInName, setSignInName] = createSignal("");
  const [opened, setOpened] = createSignal<ReferentId>();
  const [settings, setSettings] = createSignal(false);

  useAggregate(() => ({ kind: "access", id: props.workspace }));
  const document = createMemo(() => {
    revision();
    return (props.session.view({ kind: "section", id: props.section }) as SectionState | undefined)?.document;
  });
  useAggregate(() => {
    const id = document();
    return id ? { kind: "access", id } : undefined;
  });
  // The referents of the workspace leave out comments, which belong to the documents they annotate.
  const referentIds = useWatch(() => ({ kind: "referentsOf", workspace: props.workspace }));
  useAggregates(() => (referentIds() ?? []).map((id): Target => ({ kind: "referent", id })));
  const referents = createMemo(() => (revision(), Referents.referentsOf(props.session, referentIds() ?? [])));

  const status = createMemo(() => {
    revision();
    const rejections = props.session.rejections();
    return {
      online: props.session.online(),
      latency: props.session.latency(),
      pending: props.session.pendingCount(),
      streams: props.session.subscribed(),
      rejections: rejections.length,
      lastRejection: rejections.length > 0 ? describeRejection(rejections[rejections.length - 1]!.error) : "",
    };
  });

  // The role on the section: the strongest one granted on its workspace or its document.
  const role = createMemo(() => {
    revision();
    const id = document();
    return Grants.roleOf(props.session, id ? [props.workspace, id] : [props.workspace], props.session.name);
  });

  return (
    <section class="flex min-w-0 flex-1 flex-col gap-3 rounded-lg bg-panel p-4 md:min-w-96">
      <header class="flex flex-wrap items-center gap-3">
        <h2 class="text-lg font-bold">Client {props.session.name ?? "(anonymous)"}</h2>
        <Show when={props.session.actor.kind === "anonymous" ? props.session.actor.id : undefined}>
          {(guest) => <span class="text-sm text-dim">ゲスト {guest()}</span>}
        </Show>
        <Show
          when={props.session.name !== undefined}
          fallback={(
            <form class="flex items-center gap-1 text-sm"
              onSubmit={(event) => {
                event.preventDefault();
                const name = signInName().trim();
                if (name !== "") props.onSignAs(name);
              }}
            >
              <input class="w-20 rounded border border-dim/40 bg-base px-1" aria-label="ログインする名前" placeholder="名前"
                value={signInName()} onInput={(event) => setSignInName(event.currentTarget.value)}
              />
              <button type="submit" class="rounded border border-dim/40 px-2 py-0.5 text-dim hover:text-main">ログイン</button>
            </form>
          )}
        >
          <button type="button" class="rounded border border-dim/40 px-2 py-0.5 text-sm text-dim hover:text-main"
            onClick={() => props.onSignAs(undefined)}
          >
            ログアウト
          </button>
        </Show>
        <button
          type="button"
          class={[
            "rounded px-2 py-0.5 text-sm",
            status().online ? "bg-link/20 text-link" : "bg-accent/20 text-accent",
          ]}
          onClick={() => props.session.setOnline(!props.session.online())}
        >
          {status().online ? "online" : "offline"}
        </button>
        <label class="flex items-center gap-1 text-sm text-dim">
          latency
          <select
            class="rounded border border-dim/40 bg-base px-1"
            onChange={(event) => props.session.setLatency(Number(event.currentTarget.value))}
          >
            <For each={latencies}>
              {(ms) => <option value={ms} selected={ms === status().latency}>{ms} ms</option>}
            </For>
          </select>
        </label>
        <span class="ml-auto text-sm text-dim" data-testid="streams" title={status().streams.join("\n")}>
          streams {status().streams.length}
        </span>
        <span class="text-sm text-dim">
          pending {status().pending}
          <Show when={status().rejections > 0}> / rejected {status().rejections} ({status().lastRejection})</Show>
        </span>
      </header>

      <div class="flex flex-wrap items-center gap-3 text-sm text-dim">
        <span data-testid="role">role <span class="font-bold text-main">{role() ?? "none"}</span></span>
        <button type="button" class="rounded border border-dim/40 px-2 py-0.5 hover:text-main" aria-expanded={settings() ? "true" : "false"}
          onClick={() => setSettings(!settings())}
        >
          権限設定
        </button>
      </div>

      <Show when={settings()}>
        <AccessPanel session={props.session} workspace={props.workspace} section={props.section} onClose={() => setSettings(false)} />
      </Show>

      <SectionView session={props.session} section={props.section} onOpen={setOpened} />

      <div>
        <h3 class="mb-1 text-sm font-bold text-dim">Referents</h3>
        <ul class="flex flex-wrap gap-2 text-sm">
          <For each={referents()} fallback={<li class="text-dim">none</li>}>
            {(referent) => (
              <li>
                <button type="button" class="rounded bg-link/15 px-2 py-0.5 text-link hover:bg-link/25"
                  onClick={() => setOpened(referent.id)}
                >
                  {referent.label}
                </button>
              </li>
            )}
          </For>
        </ul>
      </div>

      <Show when={opened()} keyed>
        {(referent) => (
          <ReferentDetail session={props.session} referent={referent} onOpen={setOpened} onClose={() => setOpened(undefined)} />
        )}
      </Show>
    </section>
  );
}
