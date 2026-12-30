import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

import { typia } from "../../develop/typia.ts";

export default defineConfig({
  plugins: [solid(), tailwindcss(), typia()],
  resolve: {
    dedupe: ["solid-js", "@solidjs/web"],
    // The stories are in other packages, which do not install Storybook.
    alias: { "storybook/test": fileURLToPath(import.meta.resolve("storybook/test")) },
    // Resolves `@/<package>/*` through the `paths` of the tsconfig nearest to each file.
    tsconfigPaths: true,
  },
});
