import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, statfs } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

import { parallel, portsOf } from "./servers";

/** Runs the script `name` of `project`, in a process group of its own, so that what it starts can be stopped with it. */
const run = (project: string, name: string, env: NodeJS.ProcessEnv = {}): ChildProcess =>
  spawn("pnpm", ["--filter", project, name], {
    env: { ...process.env, ...env }, detached: true, stdio: ["ignore", "ignore", "inherit"],
  });

/** How much the data of all the workers of a run may take, in bytes, with room to spare. */
const dataSize = 1.5 * 2 ** 30;

/**
 * Makes a folder for the data of the workers: in shared memory where it has the room, as in the dev container, since a
 * command mostly waits for the disk, and among the temporary files otherwise.
 */
const makeDataFolder = async (): Promise<string> => {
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

/**
 * Builds `@/worker` for the tests and starts every server they run on, all at once, where Playwright's `webServer`
 * would start one after another. Returns what stops them and removes their data.
 */
export default async function startServers(): Promise<() => Promise<void>> {
  const [code] = await once(run("@/worker", "build:e2e"), "exit");
  if (code !== 0) throw new Error("Could not build the worker");
  const servers: ChildProcess[] = [];
  const data = await makeDataFolder();
  const stop = async () => {
    await Promise.all(servers.map(async (server) => {
      if (server.pid === undefined || server.exitCode !== null || server.signalCode !== null) return;
      const ended = once(server, "exit");
      process.kill(-server.pid);
      await ended;
    }));
    // What a server started may still write for a moment after it ended.
    await rm(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  };
  const start = (project: string, name: string, port: number, env: NodeJS.ProcessEnv) => {
    const server = run(project, name, env);
    servers.push(server);
    return answers(server, port);
  };
  try {
    await Promise.all(Array.from({ length: parallel }, (_, index) => portsOf(index)).flatMap(({ web, worker }) => {
      const env = { WEB_PORT: String(web), WORKER_PORT: String(worker) };
      return [start("@/web", "dev", web, env), start("@/worker", "serve:e2e", worker, { ...env, TMPDIR: data })];
    }));
  } catch (error) {
    await stop();
    throw error;
  }
  return stop;
}
