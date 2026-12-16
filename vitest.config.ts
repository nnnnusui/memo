import { defineConfig } from "vitest/config";

import { typia } from "./develop/typia.ts";

export default defineConfig({
  plugins: [typia()],
  resolve: {
    // Resolves `@/<package>/*` through the `paths` of the tsconfig nearest to each file.
    tsconfigPaths: true,
  },
  test: {
    include: ["packages/*/src/**/*.spec.ts"],
    // The lint plugin's tests run Oxlint many times over; `pnpm test:lint-plugins` runs them apart.
    exclude: ["packages/eslint-plugin-jsx-class/**", "**/node_modules/**"],
  },
});
