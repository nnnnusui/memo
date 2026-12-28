import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

import { typia } from "../../develop/typia.ts";

/** The specs of this package, run in workerd with the Durable Objects of `cloudflare.config.ts`. */
export default defineConfig({
  plugins: [typia(), cloudflareTest({
    config: true,
    miniflare: {
      bindings: {
        GOOGLE_CLIENT_ID: "client", GOOGLE_CLIENT_SECRET: "secret",
        GITHUB_CLIENT_ID: "github-client", GITHUB_CLIENT_SECRET: "github-secret",
      },
    },
  })],
  resolve: { tsconfigPaths: true },
  test: {
    name: "worker",
    include: ["src/**/*.spec.ts"],
    // The first request to a Durable Object waits for the Worker's modules to be transformed.
    testTimeout: 20_000,
  },
});
