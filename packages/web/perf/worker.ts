import { Command } from "@/shared/core/es/runtime/Command";
import type { Step } from "@/web/notes/Annotate";
import type { Network, Socket } from "@/web/sync/Network";
import { createWorkerServer, type WorkerServer } from "@/web/sync/WorkerServer";

import { answers, makeDataFolder, removeData, run, stopServer } from "../e2e/startServers";

import { owner } from "./memoryWorker";
import { percentile } from "./report";
import type { Chains } from "./workload";

const networkOf = (port: number): Network => ({
  fetch: (path, init) => fetch(`http://127.0.0.1:${port}${path}`, init),
  open: (path) => new WebSocket(`ws://127.0.0.1:${port}${path}`) as unknown as Socket,
});

export type RunningWorker = {
  server: WorkerServer;
  network: Network;
  /** Each step in milliseconds, in order. Throws when one is refused. */
  run: (steps: readonly Step[]) => Promise<number[]>;
  /** As `run`, `lanes` chains at once. */
  runAll: (chains: Chains, lanes?: number) => Promise<number[]>;
  /** The median time in milliseconds of a few times, and the size in bytes, of an answer to the owner. */
  ask: (path: string, body: unknown, repeats?: number) => Promise<{ ms: number; bytes: number; answer: any }>;
  stop: () => Promise<void>;
};

/** The built worker, on an empty store of its own. */
export const startWorker = async (port: number): Promise<RunningWorker> => {
  const data = await makeDataFolder();
  const child = run("@/worker", "serve:e2e", { WORKER_PORT: String(port), TMPDIR: data });
  const stop = async () => {
    await stopServer(child);
    await removeData(data);
  };
  await answers(child, port).catch(async (error: unknown) => {
    await stop();
    throw error;
  });
  const network = networkOf(port);
  const server = createWorkerServer(network);

  const runSteps = async (steps: readonly Step[]): Promise<number[]> => {
    const times: number[] = [];
    for (const { target, kind, payload } of steps) {
      const began = performance.now();
      const result = await server.dispatch(target, Command.create(kind, payload), owner);
      times.push(performance.now() - began);
      if (!result.ok) throw new Error(`${kind} was refused: ${JSON.stringify(result.error)}`);
    }
    return times;
  };

  return {
    server,
    network,
    run: runSteps,
    runAll: async (chains, lanes = 16) => {
      const waiting = [...chains];
      const times = await Promise.all(Array.from({ length: lanes }, async () => {
        const own: number[] = [];
        for (let steps = waiting.shift(); steps; steps = waiting.shift()) own.push(...await runSteps(steps));
        return own;
      }));
      return times.flat();
    },
    ask: async (path, body, repeats = 5) => {
      const times: number[] = [];
      let text = "";
      while (times.length < repeats) {
        const began = performance.now();
        const response = await network.fetch(path, {
          method: "POST", headers: { "Content-Type": "application/json", "Development-User": "owner" }, body: JSON.stringify(body),
        });
        text = await response.text();
        if (!response.ok) throw new Error(`${path} answered ${response.status}: ${text}`);
        times.push(performance.now() - began);
      }
      return { ms: percentile(times, 0.5), bytes: text.length, answer: JSON.parse(text) };
    },
    stop,
  };
};
