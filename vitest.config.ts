import { defineConfig } from "vitest/config";

import { typia } from "./develop/typia.ts";

export default defineConfig({
  test: {
    projects: [
      {
        plugins: [typia()],
        resolve: {
          // Resolves `@/<package>/*` through the `paths` of the tsconfig nearest to each file.
          tsconfigPaths: true,
        },
        test: {
          name: "node",
          include: ["packages/*/src/**/*.spec.ts", "develop/*.spec.ts"],
          // The lint plugin's tests run Oxlint many times over; `pnpm test:lint-plugins` runs them apart. The worker's
          // run in workerd.
          exclude: ["packages/_eslint-plugin-jsx-class/**", "packages/worker/**", "**/node_modules/**"],
        },
      },
      "packages/worker/vitest.config.ts",
    ],
  },
});
