import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

import { typia } from "../../develop/typia.ts";

const root = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root,
  plugins: [
    // Client mode: the plugin generates the entries around `src/App.tsx`, wrapped in `src/Document.tsx`, and
    // `vite build` prerenders the shell into a static `dist/client`.
    solid({
      start: { app: resolve(root, "src/App.tsx"), document: resolve(root, "src/Document.tsx") },
      diagnostics: true,
    }),
    tailwindcss(),
    // The bus of `LocalServer` validates commands with the validators Typia writes.
    typia(),
  ],
  // `localhost` may resolve to `::1` only, which the dev container's port forwarding (to 127.0.0.1) cannot reach.
  server: { host: "0.0.0.0", port: 3000, strictPort: true },
  build: { target: "esnext" },
  resolve: {
    dedupe: ["solid-js", "@solidjs/web"],
    // Resolves `@/<package>/*` through the `paths` of the tsconfig nearest to each file.
    tsconfigPaths: true,
  },
});
