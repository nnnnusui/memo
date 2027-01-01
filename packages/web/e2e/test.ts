import { test as base } from "@playwright/test";

import { dataVariable, portsOf } from "./servers";
import { serveWorker } from "./startServers";

/** A page that is opened first stores its samples before it shows. */
export const samplesStored = { timeout: 30_000 };

/** A test leaves about 22 MB, and shared memory has to hold the data of every server that runs at once. */
const testsPerServer = 8;

type WorkerFixtures = {
  /** Before each test, as only then does no page use the server that may be replaced. */
  prepareWorker: () => Promise<void>;
};

/** The pages open on the servers of the tests that run one after another with this one. */
export const test = base.extend<object, WorkerFixtures>({
  // oxlint-disable-next-line no-empty-pattern
  prepareWorker: [async ({}, use, { parallelIndex }) => {
    const data = process.env[dataVariable];
    if (data === undefined) throw new Error(`${dataVariable} is not set`);
    let stop = async () => {};
    let tests = 0;
    await use(async () => {
      if (tests++ % testsPerServer > 0) return;
      await stop();
      stop = await serveWorker(portsOf(parallelIndex).worker, data);
    });
    await stop();
  }, { scope: "worker" }],
  // IPv4 on purpose, as the servers listen there.
  baseURL: async ({ prepareWorker }, use, { parallelIndex }) => {
    await prepareWorker();
    await use(`http://127.0.0.1:${portsOf(parallelIndex).web}`);
  },
});
