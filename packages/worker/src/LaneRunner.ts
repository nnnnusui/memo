import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import type { Lane } from "./SqliteEventStore";

/** `failures`: how many attempts have failed in a row, or 0 when every event was consumed. */
export type RunResult = { failures: number };

/**
 * Runs `consume` on the events of `lane` until none is left or it throws. `consume` moves the lane itself. One run is
 * made at a time: a call during a run gets the result of that one, which takes the events stored meanwhile too.
 */
export const createLaneRunner = (p: {
  lane: Lane;
  /** How many events `consume` is given at once. */
  limit?: number;
  consume: (events: readonly StoredEvent[]) => Promise<void>;
}): (() => Promise<RunResult>) => {
  let running: Promise<RunResult> | undefined;

  const run = async (): Promise<RunResult> => {
    // Lets the caller set `running` first, as a run with nothing to do would otherwise clear it before.
    await Promise.resolve();
    try {
      for (;;) {
        const events = p.lane.next(p.limit);
        if (events.length === 0) return { failures: 0 };
        await p.consume(events);
      }
    } catch (error) {
      console.warn("events are left to be sent again", error);
      return { failures: p.lane.failed() };
    } finally {
      // In the same turn as the last look at the lane, so no event stored after it is left to a run that has ended.
      running = undefined;
    }
  };

  return () => (running ??= run());
};

/** How long to wait after `failures` attempts, in milliseconds: from one second, doubled each time, to ten minutes. */
export const retryDelay = (failures: number): number => Math.min(1000 * 2 ** (failures - 1), 600_000);
