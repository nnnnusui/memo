import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

import { typia } from "../../../develop/typia.ts";

export default defineConfig({
  root: fileURLToPath(new URL("..", import.meta.url)),
  plugins: [typia()],
  resolve: { tsconfigPaths: true },
  test: {
    include: ["perf/*.perf.ts"],
    globalSetup: "perf/prepare.ts",
    // Each file keeps one core busy, or a few with its server or its browser, so that a few at once do not slow each other.
    maxWorkers: 4,
    maxConcurrency: 6,
    testTimeout: 1_200_000,
    hookTimeout: 300_000,
  },
});
