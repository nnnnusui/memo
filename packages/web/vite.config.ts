import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

import { typia } from "../../develop/typia.ts";

const root = dirname(fileURLToPath(import.meta.url));

/** Given by the browser tests, which run several servers of the web and of `@/worker` at once. */
const { WEB_PORT, WORKER_PORT } = process.env;

export default defineConfig({
  root,
  // Servers that start at once must not write the same prebundled dependencies.
  cacheDir: WEB_PORT ? `node_modules/.vite/${WEB_PORT}` : "node_modules/.vite",
  plugins: [
    // Client mode: the plugin generates the entries around `src/App.tsx`, wrapped in `src/Document.tsx`, and
    // `vite build` prerenders the shell into a static `dist/client`.
    solid({
      start: { app: resolve(root, "src/App.tsx"), document: resolve(root, "src/Document.tsx") },
      diagnostics: true,
    }),
    tailwindcss(),
    // The aggregates that the client predicts with hold the validators Typia writes.
    typia(),
  ],
  // `localhost` may resolve to `::1` only, which the dev container's port forwarding (to 127.0.0.1) cannot reach.
  server: {
    host: "0.0.0.0",
    port: Number(WEB_PORT ?? 3000),
    strictPort: true,
    // `@/worker`, on its development server, as if it served the page.
    proxy: { "/api": { target: `http://127.0.0.1:${WORKER_PORT ?? 3100}`, ws: true, rewrite: (path) => path.replace(/^\/api/, "") } },
  },
  build: { target: "esnext" },
  resolve: {
    dedupe: ["solid-js", "@solidjs/web"],
    // Resolves `@/<package>/*` through the `paths` of the tsconfig nearest to each file.
    tsconfigPaths: true,
  },
});
