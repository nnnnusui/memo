import { bindings, defineConfig, exports } from "cf/config";

export default defineConfig({
  worker: {
    name: "memo",
    entrypoint: "./src/worker.ts",
    compatibilityDate: "2026-12-01",
    env: {
      AGGREGATE: bindings.durableObject({ worker: "memo", exportName: "AggregateDO" }),
      PROJECTION: bindings.durableObject({ worker: "memo", exportName: "ProjectionDO" }),
    },
    exports: {
      AggregateDO: exports.durableObject({ storage: "sqlite" }),
      ProjectionDO: exports.durableObject({ storage: "sqlite" }),
    },
  },
});
