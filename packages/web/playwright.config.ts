import { defineConfig, devices } from "@playwright/test";

import { parallel } from "./e2e/servers";

/** Browser tests of the web, against servers of it and of `@/worker` that are started for them alone. */
export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.e2e.ts",
  globalSetup: "./e2e/startServers.ts",
  fullyParallel: true,
  workers: parallel,
  // Every page first stores its own samples, which takes several seconds.
  timeout: 60_000,
  reporter: "list",
  use: { trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
