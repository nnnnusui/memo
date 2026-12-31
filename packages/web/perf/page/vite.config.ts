import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

import { typia } from "../../../../develop/typia.ts";

/** A production build of the notebook over a network in memory. */
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [solid(), tailwindcss(), typia()],
  resolve: { dedupe: ["solid-js", "@solidjs/web"], tsconfigPaths: true },
  // Not minified, so that a profile names the functions.
  build: { target: "esnext", emptyOutDir: true, minify: false, chunkSizeWarningLimit: 4000 },
  preview: { host: "127.0.0.1" },
});
