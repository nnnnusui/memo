import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

import { typia } from "../../develop/typia.ts";

export default defineConfig({
  plugins: [typia(), cloudflare()],
  resolve: { tsconfigPaths: true },
  server: { host: "127.0.0.1", port: 3100, strictPort: true },
});
