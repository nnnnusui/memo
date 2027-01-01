import { availableParallelism } from "node:os";

/**
 * How many tests run at once, each on its own server of the web and of `@/worker`: a local worker runs on one core, so
 * tests that share one wait for each other. Each takes about four cores with its browser.
 */
export const parallel = Math.min(6, Math.max(1, Math.floor(availableParallelism() / 4)));

/** `index` is from 0 up to `parallel`. */
export const portsOf = (index: number) => ({ web: 3200 + index, worker: 3300 + index });

/** The environment variable with the folder for the data of a run. */
export const dataVariable = "E2E_DATA";
