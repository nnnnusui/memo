import { createEffect, createMemo, createSignal, onCleanup, type Accessor } from "solid-js";

import { graphLogger } from "@/web/logger";

import type { Layout, LayoutRequest } from "./Layout";

/**
 * The last layout made, in a worker, as one of many nodes takes seconds. It may be of an earlier `request`, and is
 * `undefined` until the first is made. Of the requests that come while one is worked on, only the latest is made.
 */
export const createLayout = (request: () => LayoutRequest): Accessor<Layout | undefined> => {
  const [layout, setLayout] = createSignal<Layout>();
  // As text, so that a graph made anew with the same nodes and edges is not laid out again.
  const text = createMemo(() => JSON.stringify(request()));
  let worker: Worker | undefined;
  let working = false;
  let waiting: string | undefined;
  const send = (next: string) => {
    if (working) {
      waiting = next;
      return;
    }
    worker ??= start();
    working = true;
    worker.postMessage(next);
  };
  const finish = () => {
    working = false;
    const next = waiting;
    waiting = undefined;
    if (next !== undefined) send(next);
  };
  const start = () => {
    const started = new Worker(new URL("./layoutWorker.ts", import.meta.url), { type: "module" });
    started.onmessage = ({ data }: MessageEvent<Layout>) => {
      setLayout(() => data);
      finish();
    };
    started.onerror = ({ message }) => {
      graphLogger.error("A graph could not be laid out: {message}", { message });
      finish();
    };
    return started;
  };
  createEffect(text, send);
  onCleanup(() => worker?.terminate());
  return layout;
};
