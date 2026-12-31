import { createRoot, createSignal, flush } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createLayout } from "./createLayout";
import type { LayoutRequest } from "./Layout";

const force = (...nodes: string[]): LayoutRequest => ({ kind: "force", nodes, edges: [] });

/** Stands in for the worker, and answers only when told to. */
const setup = () => {
  const sent: LayoutRequest[] = [];
  let answer = (_width: number) => {};
  vi.stubGlobal("Worker", class {
    onmessage: ((event: { data: unknown }) => void) | null = null;
    postMessage = (text: string) => {
      sent.push(JSON.parse(text) as LayoutRequest);
      answer = (width) => this.onmessage?.({ data: { positions: new Map(), width, height: 0 } });
    };
    terminate = () => {};
  });
  const [request, setRequest] = createSignal<LayoutRequest>(force("a"));
  const layout = createRoot(() => createLayout(request));
  flush();
  return {
    sent, layout,
    ask: (next: LayoutRequest) => {
      setRequest(() => next);
      flush();
    },
    answer: (width: number) => {
      answer(width);
      flush();
    },
  };
};

afterEach(() => void vi.unstubAllGlobals());

describe("createLayout", () => {
  it("lays the same graph out once, also when it is made anew", () => {
    const { sent, ask, answer } = setup();
    answer(1);
    ask(force("a"));
    expect(sent).toEqual([force("a")]);
  });

  it("keeps the last layout until the next is made, and skips the requests that others came after", () => {
    const { sent, layout, ask, answer } = setup();
    expect(layout()).toBeUndefined();
    ask(force("a", "b"));
    ask(force("a", "b", "c"));
    expect(sent).toEqual([force("a")]);
    answer(1);
    expect(layout()?.width).toBe(1);
    expect(sent).toEqual([force("a"), force("a", "b", "c")]);
    answer(2);
    expect(layout()?.width).toBe(2);
  });
});
