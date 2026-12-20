import { createMemo, createSignal, For, Show } from "solid-js";

import type { ReferentId, TextChunkId, WorkspaceId } from "@/core/domain/id";
import type { TextChunkState } from "@/core/domain/textChunk/TextChunk";
import type { Target } from "@/shared/core/es/runtime/Command";
import { createRevision } from "@/web/fn/createRevision";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { AccessPanel } from "./AccessPanel";
import { describeRejection } from "./describeRejection";
import { ReferentDetail } from "./ReferentDetail";
import { useRejectionToasts } from "./toast/RejectionToasts";
import { RelationFocusProvider, useRelationFocus } from "./relation/RelationFocus";
import { RelationMapPanel } from "./relation/RelationMapPanel";
import { RelationSidePanel } from "./relation/RelationSidePanel";
import { TextChunkView } from "./TextChunkView";
import { mayWrite, useRole } from "./role";
import { useAggregate, useAggregates, useWatch } from "./subscription";
import { cn } from "@/web/fn/cn";
import { EditMode, EditToggle } from "./EditScope";

const latencies = [0, 300, 1500];

/**
 * One client: its connection controls, its role on the text chunk, the text chunk to edit and annotate, its referents, the
 * relation map of the workspace, the detail view of the referent opened from the list or from a tooltip, the side
 * panel of the relations in focus, and the settings of the roles. Its `EditToggle` makes the pane read-only, as it always
 * is for a user who may not write, which hides the means of editing; the parts that are read by default are edited on
 * their own, through `EditScope`, either way. The settings of the roles are not content, and stay. An owner sets
 * the roles of the others there, as switching who is signed in would. It reads what it shows, inside a
 * `SubscriptionProvider` of its session. Signing in or out is asked of the owner of the session, which replaces it.
 */
export function ClientPane(props: {
  session: ClientSession;
  workspace: WorkspaceId;
  chunk: TextChunkId;
  /** Signs the pane in as `name`, or out when `name` is `undefined`. */
  onSignAs: (name: string | undefined) => void;
}) {
  useRejectionToasts(() => props.session);
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const [signInName, setSignInName] = createSignal("");
  const [opened, setOpened] = createSignal<ReferentId>();
  const [settings, setSettings] = createSignal(false);
  const [map, setMap] = createSignal(false);

  useAggregate(() => ({ kind: "access", id: props.workspace }));
  const document = createMemo(() => {
    revision();
    return (props.session.view({ kind: "textChunk", id: props.chunk }) as TextChunkState | undefined)?.document;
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

  // The role on the text chunk: the strongest one granted on its workspace or its document.
  const role = useRole(() => props.session, () => {
    const id = document();
    return id ? [props.workspace, id] : [props.workspace];
  });

  return (
    <RelationFocusProvider>
      {/* The pane is edited until it is switched to reading, and only read by a user who may not write. */}
      <EditMode label="ペイン" writable={mayWrite(role())} initial>
      <section class="flex-1 min-w-0 md:min-w-96 p-4 bg-panel rounded-lg flex flex-col gap-3">
        <header class="flex flex-wrap items-center gap-3">
          <h2 class="font-bold text-lg">Client {props.session.name ?? "(anonymous)"}</h2>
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
                <input class="w-20 px-1 bg-base border border-dim/40 rounded"
                  aria-label="ログインする名前"
                  placeholder="名前"
                  value={signInName()}
                  onInput={(event) => setSignInName(event.currentTarget.value)}
                />
                <button class="px-2 py-0.5 border border-dim/40 rounded text-dim hover:text-main"
                  type="submit"
                >ログイン</button>
              </form>
            )}
          >
            <button class="px-2 py-0.5 border border-dim/40 rounded text-sm text-dim hover:text-main"
              type="button"
              onClick={() => props.onSignAs(undefined)}
            >
              ログアウト
            </button>
          </Show>
          <button
            class={cn(
              "px-2 py-0.5 bg-accent/20 data-[online]:bg-link/20 rounded",
              "text-sm text-accent data-[online]:text-link",
            )}
            type="button"
            data-online={status().online}
            onClick={() => props.session.setOnline(!props.session.online())}
          >
            {status().online ? "online" : "offline"}
          </button>
          <label class="flex items-center gap-1 text-sm text-dim">
            latency
            <select class="px-1 bg-base border border-dim/40 rounded"
              onChange={(event) => props.session.setLatency(Number(event.currentTarget.value))}
            >
              <For each={latencies}>
                {(ms) => <option value={ms} selected={ms === status().latency}>{ms} ms</option>}
              </For>
            </select>
          </label>
          <span class="ml-auto text-sm text-dim"
            data-testid="streams"
            title={status().streams.join("\n")}
          >
            streams {status().streams.length}
          </span>
          <span class="text-sm text-dim">
            pending {status().pending}
            <Show when={status().rejections > 0}> / rejected {status().rejections} ({status().lastRejection})</Show>
          </span>
        </header>

        <div class="flex flex-wrap items-center gap-3 text-sm text-dim">
          <span data-testid="role">role <span class="font-bold text-main">{role() ?? "none"}</span></span>
          <button class="px-2 py-0.5 border border-dim/40 rounded hover:text-main"
            type="button"
            aria-expanded={settings() ? "true" : "false"}
            onClick={() => setSettings(!settings())}
          >
            権限設定
          </button>
          <EditToggle class="p-1 text-base/none" />
        </div>

        <Show when={settings()}>
          <AccessPanel session={props.session} workspace={props.workspace} chunk={props.chunk} onClose={() => setSettings(false)} />
        </Show>

        <div class="flex flex-wrap items-start gap-3">
          <div class="flex-1 min-w-80 flex flex-col gap-3">
            <TextChunkView session={props.session} chunk={props.chunk} onOpen={setOpened} />

            <div>
              <div class="mb-1 flex items-center gap-2">
                <h3 class="font-bold text-sm text-dim">Referents</h3>
                <button class="px-2 py-0.5 border border-dim/40 rounded text-sm text-dim hover:text-main"
                  type="button"
                  aria-expanded={map() ? "true" : "false"}
                  onClick={() => setMap(!map())}
                >
                  関係性マップ
                </button>
              </div>
              <ul class="flex flex-wrap gap-2 text-sm">
                <For each={referents()} fallback={<li class="text-dim">none</li>}>
                  {(referent) => (
                    <li>
                      <button class="px-2 py-0.5 bg-link/15 hover:bg-link/25 rounded text-link"
                        type="button"
                        onClick={() => setOpened(referent.id)}
                      >
                        {Referents.nameOf(referent)}
                      </button>
                    </li>
                  )}
                </For>
              </ul>
            </div>

            <Show when={map()}>
              <RelationMapPanel session={props.session} workspace={props.workspace} onOpen={setOpened} onClose={() => setMap(false)} />
            </Show>

            <Show when={opened()} keyed>
              {(referent) => (
                <ReferentDetail session={props.session} referent={referent} onOpen={setOpened} onClose={() => setOpened(undefined)} />
              )}
            </Show>
          </div>
          <FocusedRelations session={props.session} workspace={props.workspace} onOpen={setOpened} />
        </div>
      </section>
      </EditMode>
    </RelationFocusProvider>
  );
}

/** The side panel of the pane, while a referent's relations are in focus. */
function FocusedRelations(props: { session: ClientSession; workspace: WorkspaceId; onOpen: (referent: ReferentId) => void }) {
  const focus = useRelationFocus();
  return (
    <Show when={focus.referent()} keyed>
      {(referent) => (
        <div class="shrink-0 w-full lg:w-80">
          <RelationSidePanel session={props.session} workspace={props.workspace} referent={referent} onOpen={props.onOpen} />
        </div>
      )}
    </Show>
  );
}
