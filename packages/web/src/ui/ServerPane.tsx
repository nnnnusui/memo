import { createMemo, For } from "solid-js";

import { createRevision } from "@/web/fn/createRevision";
import type { WorkerServer } from "@/web/sync/WorkerServer";

/** How many of the latest events the log shows. */
const shownEvents = 100;

const summary = (payload: unknown): string => {
  const text = JSON.stringify(payload);
  return text.length > 120 ? `${text.slice(0, 120)}…` : text;
};

/** The events that the commands sent from this page led to directly, newest first. */
export function ServerPane(props: { server: WorkerServer }) {
  const revision = createRevision((listener) => props.server.follow(listener));
  const events = createMemo(() => {
    revision();
    return props.server.log().slice(-shownEvents).reverse();
  });
  const count = createMemo(() => (revision(), props.server.log().length));

  return (
    <section class="p-4 bg-panel rounded-lg flex flex-col gap-2">
      <h2 class="font-bold text-lg">Stored events <span class="font-normal text-sm text-dim">({count()})</span></h2>
      <ol class="max-h-80 flex flex-col gap-1 overflow-auto text-xs font-mono">
        <For each={events()}>
          {(event) => (
            <li class="flex gap-2">
              <span class="shrink-0 text-dim">{event.stream.slice(0, event.stream.indexOf(":"))}#{event.revision}</span>
              <span class="shrink-0 text-link">{event.kind}</span>
              <span class="truncate text-dim">{summary(event.payload)}</span>
            </li>
          )}
        </For>
      </ol>
    </section>
  );
}
