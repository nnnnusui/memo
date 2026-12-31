import { createRoot, createSignal, flush } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createGrowing } from "./createGrowing";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const nextFrame = () => {
  vi.runOnlyPendingTimers();
  flush();
};

describe("createGrowing", () => {
  it("gives some more of the list on each frame until it is all there, then what the list grows by", () => {
    const [list, setList] = createSignal<readonly number[]>([1, 2, 3, 4, 5]);
    const growing = createRoot(() => createGrowing(list, 2));
    flush();
    expect(growing()).toEqual([1, 2]);
    nextFrame();
    expect(growing()).toEqual([1, 2, 3, 4]);
    nextFrame();
    expect(growing()).toEqual([1, 2, 3, 4, 5]);
    setList([1, 2, 3, 4, 5, 6, 7]);
    flush();
    nextFrame();
    expect(growing()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});
