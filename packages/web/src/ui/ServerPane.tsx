import { createMemo, For } from "solid-js";

import { createRevision } from "@/web/fn/createRevision";
import type { LocalServer } from "@/web/sync/LocalServer";

/** How many of the latest events the log shows. */
const shownEvents = 100;

const summary = (payload: unknown): string => {
  const text = JSON.stringify(payload);
  return text.length > 120 ? `${text.slice(0, 120)}…` : text;
};

/** The event log of the server, newest first. */
export function ServerPane(props: { server: LocalServer }) {
  const revision = createRevision((listener) => props.server.follow(listener));
  const events = createMemo(() => {
    revision();
    return props.server.log().slice(-shownEvents).reverse();
  });
  const count = createMemo(() => (revision(), props.server.log().length));

  return (
    <section class="flex flex-col gap-2 rounded-lg bg-panel p-4">
      <h2 class="text-lg font-bold">Server events <span class="text-sm font-normal text-dim">({count()})</span></h2>
      <ol class="flex max-h-80 flex-col gap-1 overflow-auto font-mono text-xs">
        <For each={events()}>
          {(event) => (
            <li class="flex gap-2">
              <span class="shrink-0 text-dim">{event.stream.slice(0, event.stream.indexOf(":"))}#{event.version}</span>
              <span class="shrink-0 text-link">{event.kind}</span>
              <span class="truncate text-dim">{summary(event.payload)}</span>
            </li>
          )}
        </For>
      </ol>
    </section>
  );
}
