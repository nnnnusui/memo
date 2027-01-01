import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, statfs } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

import { dataVariable, parallel, portsOf } from "./servers";

/** In a process group of its own, so that what the script starts can be stopped with it. */
export const run = (project: string, name: string, env: NodeJS.ProcessEnv = {}): ChildProcess =>
  spawn("pnpm", ["--filter", project, name], {
    env: { ...process.env, ...env }, detached: true, stdio: ["ignore", "ignore", "inherit"],
  });

/** For all the workers of a run, in bytes, with room to spare. */
const dataSize = 1.5 * 2 ** 30;

/**
 * In shared memory where it has the room, as in the dev container, since a command mostly waits for the disk, and among
 * the temporary files otherwise.
 */
export const makeDataFolder = async (): Promise<string> => {
  const shared = "/dev/shm";
  const free = await statfs(shared).then(({ bavail, bsize }) => bavail * bsize, () => 0);
  return mkdtemp(join(free >= dataSize ? shared : tmpdir(), "memo-e2e-"));
};

/** Resolves once `server` answers at `port`. */
const answers = async (server: ChildProcess, port: number): Promise<void> => {
  const until = Date.now() + 60_000;
  while (Date.now() < until) {
    if (server.exitCode !== null) throw new Error(`The server for port ${port} ended with ${server.exitCode}`);
    if (await fetch(`http://127.0.0.1:${port}`).then(() => true, () => false)) return;
    await wait(200);
  }
  throw new Error(`The server for port ${port} does not answer`);
};

/** With what it started. */
const stopServer = async (server: ChildProcess): Promise<void> => {
  if (server.pid === undefined || server.exitCode !== null || server.signalCode !== null) return;
  const ended = once(server, "exit");
  process.kill(-server.pid);
  await ended;
};

/** What a server that has just ended may still write to for a moment. */
export const removeData = (folder: string): Promise<void> => rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });

/** The built worker, on an empty store of its own in `data`. Returns what stops it and removes the store. */
export const serveWorker = async (port: number, data: string): Promise<() => Promise<void>> => {
  const store = await mkdtemp(join(data, "worker-"));
  const server = run("@/worker", "serve:e2e", { WORKER_PORT: String(port), TMPDIR: store });
  const stop = async () => {
    await stopServer(server);
    await removeData(store);
  };
  try {
    await answers(server, port);
  } catch (error) {
    await stop();
    throw error;
  }
  return stop;
};

/**
 * Builds the worker for the tests to serve, and starts every server of the web at once, where Playwright's `webServer`
 * would start one after another. Returns what stops them and removes the data of the run.
 */
export default async function startServers(): Promise<() => Promise<void>> {
  const [code] = await once(run("@/worker", "build:e2e"), "exit");
  if (code !== 0) throw new Error("Could not build the worker");
  const servers: ChildProcess[] = [];
  const data = await makeDataFolder();
  // Playwright hands the environment on to the processes that run the tests.
  process.env[dataVariable] = data;
  const stop = async () => {
    await Promise.all(servers.map(stopServer));
    await removeData(data);
  };
  try {
    await Promise.all(Array.from({ length: parallel }, (_, index) => portsOf(index)).map(({ web, worker }) => {
      const server = run("@/web", "dev", { WEB_PORT: String(web), WORKER_PORT: String(worker) });
      servers.push(server);
      return answers(server, web);
    }));
  } catch (error) {
    await stop();
    throw error;
  }
  return stop;
}
