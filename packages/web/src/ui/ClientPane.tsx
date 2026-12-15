import { createMemo, createSignal, For, Show } from "solid-js";

import type { ReferentId, SectionId } from "@/domain/id";
import { commentKind } from "@/domain/referent/Referent";
import { createRevision } from "@/web/fn/createRevision";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { ReferentDetail } from "./ReferentDetail";
import { SectionView } from "./SectionView";

const latencies = [0, 300, 1500];

/**
 * One client: its connection controls, the section to edit and annotate, its referents, and the detail view of the
 * referent opened from the list or from a tooltip.
 */
export function ClientPane(props: { session: ClientSession; section: SectionId }) {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const [opened, setOpened] = createSignal<ReferentId>();

  const referents = createMemo(() =>
    (revision(), Referents.all(props.session).filter((referent) => referent.kind !== commentKind)));

  const status = createMemo(() => {
    revision();
    return {
      online: props.session.online(),
      latency: props.session.latency(),
      pending: props.session.pendingCount(),
      rejections: props.session.rejections().length,
    };
  });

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
        <span class="ml-auto text-sm text-dim">
          pending {status().pending}
          <Show when={status().rejections > 0}> / rejected {status().rejections}</Show>
        </span>
      </header>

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
