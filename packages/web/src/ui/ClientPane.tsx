import { createMemo, createSignal, For, Show } from "solid-js";

import type { AccessState } from "@/core/domain/access/Access";
import { Role } from "@/core/domain/access/Role";
import type { ReferentId, SectionId, WorkspaceId } from "@/core/domain/id";
import type { Target } from "@/shared/core/es/runtime/Command";
import { createRevision } from "@/web/fn/createRevision";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { ReferentDetail } from "./ReferentDetail";
import { SectionView } from "./SectionView";
import { useAggregate, useAggregates, useWatch } from "./subscription";

const latencies = [0, 300, 1500];

/** A short reason for a rejected command, such as `needs editor`. */
const describeRejection = (error: unknown): string => {
  const { kind, reason } = (error ?? {}) as { kind?: string; reason?: { kind?: string; role?: string } };
  if (kind !== "forbidden") return kind ?? "rejected";
  return reason?.kind === "needsRole" ? `needs ${reason.role}` : `forbidden: ${reason?.kind ?? "?"}`;
};

/**
 * One client: its connection controls, its role in `workspace`, the section to edit and annotate, its referents, and
 * the detail view of the referent opened from the list or from a tooltip. An owner also sets the roles of the others,
 * as switching who is signed in would. It reads what it shows, inside a `SubscriptionProvider` of its session.
 */
export function ClientPane(props: { session: ClientSession; workspace: WorkspaceId; section: SectionId }) {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const [opened, setOpened] = createSignal<ReferentId>();

  useAggregate(() => ({ kind: "access", id: props.workspace }));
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

  const grants = createMemo(() => {
    revision();
    return (props.session.view({ kind: "access", id: props.workspace }) as AccessState | undefined)?.grants ?? {};
  });
  const role = () => grants()[props.session.name];
  const others = () => Object.entries(grants()).filter(([user]) => user !== props.session.name);
  const grant = (user: string, next: Role) =>
    props.session.submit({ kind: "access", id: props.workspace }, "grant", { user, role: next });

  return (
    <section class="flex min-w-0 flex-1 flex-col gap-3 rounded-lg bg-panel p-4">
      <header class="flex flex-wrap items-center gap-3">
        <h2 class="text-lg font-bold">Client {props.session.name}</h2>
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
        <Show when={role() === "owner"}>
          <For each={others()}>
            {([user, current]) => (
              <label class="flex items-center gap-1">
                role of {user}
                <select
                  class="rounded border border-dim/40 bg-base px-1"
                  onChange={(event) => grant(user, event.currentTarget.value as Role)}
                >
                  <For each={Role.all}>
                    {(option) => <option value={option} selected={option === current}>{option}</option>}
                  </For>
                </select>
              </label>
            )}
          </For>
        </Show>
      </div>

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
