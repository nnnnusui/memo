import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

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
  ],
  server: { port: 3000 },
  build: { target: "esnext" },
  resolve: {
    dedupe: ["solid-js", "@solidjs/web"],
    // Resolves `@/<package>/*` through the `paths` of the tsconfig nearest to each file.
    tsconfigPaths: true,
  },
});
