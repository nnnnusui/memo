# Split Into Packages

Turn the single package into a pnpm monorepo under `packages/*`, following the layout of legacity_util: packages named `@/<name>`, imports such as `@/shared/core/es/DomainEvent`, each package type-checked by `tsc -b` with project references, and one vitest run at the root. Behavior does not change.

| Package | Contents | Depends on |
| --- | --- | --- |
| `@/shared` | The event sourcing core, plus the types every side uses to carry commands and events (`AnyCommand`, `StoredEvent`, `AnyAggregate`, process inputs); type utilities; `uuidv7` | — |
| `@/domain` | IDs, text (pieces, placement), the aggregates, the cross-section move, the piece index, and the registry of aggregates | `@/shared` |
| `@/server` | The event store contract and in-memory store, the command bus, the process runner | `@/shared`, `@/domain` |
| `@/client` | The replica | `@/shared` |

## Steps

- [x] Root: `pnpm-workspace.yaml`, `tsconfig.base.json` and `tsconfig.dev.base.json`, a root `package.json` whose `lint` and `test` cover every package, and a root vitest config with `resolve.tsconfigPaths`.
- [x] Move the sources into the packages, moving the shared runtime types from `src/app` and `src/domain/process.ts` into `@/shared`, and the registry from `src/app/aggregates.ts` into `@/domain`.
- [x] Rewrite imports to the package paths; give each package its `package.json` and `tsconfig.json`.
- [x] Update the architecture document and the Readme.

## Decisions Made in This Plan

- The integration test (`flow.spec.ts`) stays in `@/server`, with `@/client` as a dev dependency, since it drives the server with clients.
- Type tests run in `tsc -b`, which checks the spec files with each package; vitest runs the tests without `--typecheck`.

## Test Cases

- `pnpm lint` and `pnpm test` pass at the root with the same tests as before the split.

## Results

- `pnpm lint` exits 0 with no warnings in any package, and `pnpm test` passes 32 tests. Before the split, vitest reported 64: the same 32 tests counted once at run time and once as type tests; type tests are now checked by `tsc -b`.
- pnpm is pinned to 10.32.1, as in legacity_util: pnpm 10.34 rejects `@/shared` as a dependency name.
