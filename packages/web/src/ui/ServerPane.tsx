import { createMemo, For } from "solid-js";

import { targetOf } from "@/shared/core/es/runtime/Command";
import { createChangeCount } from "@/web/fn/createChangeCount";
import type { WorkerServer } from "@/web/sync/WorkerServer";

/** The latest events only. */
const shownEvents = 100;

const summary = (payload: unknown): string => {
  const text = JSON.stringify(payload);
  return text.length > 120 ? `${text.slice(0, 120)}…` : text;
};

/** The newest first. */
export function ServerPane(props: { server: WorkerServer }) {
  const changeCount = createChangeCount((listener) => props.server.follow(listener));
  const events = createMemo(() => {
    changeCount();
    return props.server.log().slice(-shownEvents).reverse();
  });
  const count = createMemo(() => (changeCount(), props.server.log().length));

  return (
    <section class="p-4 bg-panel rounded-lg flex flex-col gap-2">
      <h2 class="font-bold text-lg">Stored events <span class="font-normal text-sm text-dim">({count()})</span></h2>
      <ol class="max-h-80 flex flex-col gap-1 overflow-auto text-xs font-mono">
        <For each={events()}>
          {(event) => (
            <li class="flex gap-2">
              <span class="shrink-0 text-dim">{targetOf(event.stream).kind}#{event.revision}</span>
              <span class="shrink-0 text-link">{event.kind}</span>
              <span class="truncate text-dim">{summary(event.payload)}</span>
            </li>
          )}
        </For>
      </ol>
    </section>
  );
}
