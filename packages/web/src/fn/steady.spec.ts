import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { steadySwitch } from "./steady";

describe("steadySwitch", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const setup = () => {
    const changes: boolean[] = [];
    const steady = steadySwitch((on) => changes.push(on), { delay: 300, minimum: 600 });
    return { changes, steady };
  };

  it("never turns on for an input shorter than the delay", () => {
    const { changes, steady } = setup();
    steady.update(true);
    vi.advanceTimersByTime(200);
    steady.update(false);
    vi.advanceTimersByTime(1000);
    expect(changes).toEqual([]);
  });

  it("turns on after the delay, and stays on for the minimum before it turns off", () => {
    const { changes, steady } = setup();
    steady.update(true);
    vi.advanceTimersByTime(300);
    expect(changes).toEqual([true]);
    vi.advanceTimersByTime(100);
    steady.update(false);
    vi.advanceTimersByTime(400);
    expect(changes).toEqual([true]);
    vi.advanceTimersByTime(100);
    expect(changes).toEqual([true, false]);
  });

  it("stays on when the input comes back before it turns off, and turns off at once after the minimum", () => {
    const { changes, steady } = setup();
    steady.update(true);
    vi.advanceTimersByTime(300);
    steady.update(false);
    vi.advanceTimersByTime(100);
    steady.update(true);
    vi.advanceTimersByTime(1000);
    expect(changes).toEqual([true]);
    steady.update(false);
    expect(changes).toEqual([true, false]);
  });
});
