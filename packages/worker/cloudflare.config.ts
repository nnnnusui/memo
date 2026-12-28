import { bindings, defineConfig, exports } from "cf/config";

export default defineConfig({
  worker: {
    name: "memo",
    entrypoint: "./src/worker.ts",
    compatibilityDate: "2026-12-01",
    env: {
      AGGREGATE: bindings.durableObject({ worker: "memo", exportName: "AggregateDO" }),
      PROJECTION: bindings.durableObject({ worker: "memo", exportName: "ProjectionDO" }),
      FANOUT: bindings.durableObject({ worker: "memo", exportName: "FanoutDO" }),
      REALTIME: bindings.durableObject({ worker: "memo", exportName: "RealtimeDO" }),
      USER: bindings.durableObject({ worker: "memo", exportName: "UserDO" }),
      // In development, from `.dev.vars` in this folder, if it is there.
      GOOGLE_CLIENT_ID: bindings.secret(),
      GOOGLE_CLIENT_SECRET: bindings.secret(),
      GITHUB_CLIENT_ID: bindings.secret(),
      GITHUB_CLIENT_SECRET: bindings.secret(),
    },
    exports: {
      AggregateDO: exports.durableObject({ storage: "sqlite" }),
      ProjectionDO: exports.durableObject({ storage: "sqlite" }),
      FanoutDO: exports.durableObject({ storage: "sqlite" }),
      RealtimeDO: exports.durableObject({ storage: "sqlite" }),
      UserDO: exports.durableObject({ storage: "sqlite" }),
    },
  },
});
