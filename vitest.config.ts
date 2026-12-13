import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // Resolves `@/<package>/*` through the `paths` of the tsconfig nearest to each file.
    tsconfigPaths: true,
  },
  test: {
    include: ["packages/*/src/**/*.spec.ts"],
  },
});
