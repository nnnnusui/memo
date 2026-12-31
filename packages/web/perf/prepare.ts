import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { build } from "vite";

import { run } from "../e2e/startServers";

const buildWorker = async (): Promise<void> => {
  const [code] = await once(run("@/worker", "build:e2e"), "exit");
  if (code !== 0) throw new Error("Could not build the worker");
};

/** Builds the worker and the page once for all the measurements. */
export default async function prepare(): Promise<void> {
  await Promise.all([
    buildWorker(),
    build({ configFile: fileURLToPath(new URL("page/vite.config.ts", import.meta.url)), logLevel: "warn", mode: "production" }),
  ]);
}
