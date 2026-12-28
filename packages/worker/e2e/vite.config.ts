import { cloudflare } from "@cloudflare/vite-plugin";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

import { typia } from "../../../develop/typia.ts";

/**
 * The worker for the browser tests of `@/web`: built once, and served by several servers, each on the port
 * `WORKER_PORT` with its data among the temporary files (`TMPDIR`) only. It is built, as a built worker takes about
 * half the time of the development server for a command, and as a development build, which takes the `Development-User`
 * header, so it is kept in this folder, apart from the build that is deployed.
 */
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [
    typia(),
    cloudflare({
      config: (loaded) => ({ ...loaded, worker: { ...loaded.worker, entrypoint: "../src/worker.ts" } }),
      persistState: false,
      inspectorPort: false,
      types: { generate: false },
    }),
  ],
  resolve: { tsconfigPaths: true },
  preview: { host: "127.0.0.1", port: Number(process.env.WORKER_PORT), strictPort: true },
});
