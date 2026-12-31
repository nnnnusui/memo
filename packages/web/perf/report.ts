import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** `size` tells what the case was run with, and `values` what was measured, each named with its unit. */
type Row = { name: string; size: string; values: Readonly<Record<string, number>> };

const folder = fileURLToPath(new URL("results/", import.meta.url));

const short = (value: number): string => (value >= 100 ? value.toFixed(0) : value.toPrecision(3));

/** Prints each row as it is measured, and `save` writes all of them to `results/<suite>.json`. */
export const createReport = (suite: string) => {
  const rows: Row[] = [];
  return {
    add: (name: string, size: string, values: Readonly<Record<string, number>>): void => {
      rows.push({ name, size, values });
      const told = Object.entries(values).map(([key, value]) => `${key}=${short(value)}`).join("  ");
      process.stdout.write(`${suite} | ${name.padEnd(44)} | ${size.padEnd(34)} | ${told}\n`);
    },
    save: (): void => {
      mkdirSync(folder, { recursive: true });
      writeFileSync(`${folder}${suite}.json`, `${JSON.stringify(rows, null, 2)}\n`);
    },
  };
};

/** In milliseconds. One run of this much is told as it is, and shorter ones are run for about as long. */
const enough = 400;

/** The median of several runs in milliseconds, after one that warms up. */
export const time = (run: () => unknown): number => {
  const start = performance.now();
  run();
  const first = performance.now() - start;
  if (first > enough) return first;
  const times: number[] = [];
  const until = performance.now() + enough;
  do {
    const began = performance.now();
    run();
    times.push(performance.now() - began);
  } while (performance.now() < until && times.length < 50);
  return times.sort((a, b) => a - b)[Math.floor(times.length / 2)]!;
};

export const timeAsync = async (run: () => Promise<unknown>): Promise<number> => {
  const began = performance.now();
  await run();
  return performance.now() - began;
};

export const percentile = (values: readonly number[], share: number): number =>
  [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * share))]!;
