import { afterEach, beforeEach, vi } from "vitest";

/** Call it once in a spec, outside its tests. */
export const useVirtualTime = () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
};

/** Lets `ms` of virtual time pass, with the timers due in it and the promises they start. */
export const settle = (ms = 20) => vi.advanceTimersByTimeAsync(ms);
