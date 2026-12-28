import { defineConfig } from "vitest/config";

/** The plugin's tests, apart from the root run: they build the plugin and run the Oxlint binary over fixtures. */
export default defineConfig({
  test: {
    include: ["src/**/*.spec.ts"],
  },
});
