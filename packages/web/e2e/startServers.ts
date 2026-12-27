import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";

import { parallel, portsOf } from "./servers";

/** Runs the script `name` of `project`, in a process group of its own, so that what it starts can be stopped with it. */
const run = (project: string, name: string, env: NodeJS.ProcessEnv = {}): ChildProcess =>
  spawn("pnpm", ["--filter", project, name], {
    env: { ...process.env, ...env }, detached: true, stdio: ["ignore", "ignore", "inherit"],
  });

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
 * would start one after another. Returns what stops them.
 */
export default async function startServers(): Promise<() => void> {
  const [code] = await once(run("@/worker", "build:e2e"), "exit");
  if (code !== 0) throw new Error("Could not build the worker");
  const servers: ChildProcess[] = [];
  const stop = () => {
    for (const { pid, exitCode } of servers) if (pid !== undefined && exitCode === null) process.kill(-pid);
  };
  const start = (project: string, name: string, port: number, env: NodeJS.ProcessEnv) => {
    const server = run(project, name, env);
    servers.push(server);
    return answers(server, port);
  };
  try {
    await Promise.all(Array.from({ length: parallel }, (_, index) => portsOf(index)).flatMap(({ web, worker }) => {
      const env = { WEB_PORT: String(web), WORKER_PORT: String(worker) };
      return [start("@/web", "dev", web, env), start("@/worker", "serve:e2e", worker, env)];
    }));
  } catch (error) {
    stop();
    throw error;
  }
  return stop;
}
