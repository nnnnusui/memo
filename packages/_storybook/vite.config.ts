import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

import { typia } from "../../develop/typia.ts";

export default defineConfig({
  plugins: [solid(), tailwindcss(), typia()],
  // Found only as a story imports them, which would have the page reload in the middle of a test.
  optimizeDeps: { include: ["@/web > @logtape/logtape", "@/web > @/core > typia/lib/internal/*.js"] },
  resolve: {
    dedupe: ["solid-js", "@solidjs/web"],
    // The stories are in other packages, which do not install Storybook.
    alias: { "storybook/test": fileURLToPath(import.meta.resolve("storybook/test")) },
    // Resolves `@/<package>/*` through the `paths` of the tsconfig nearest to each file.
    tsconfigPaths: true,
  },
});
