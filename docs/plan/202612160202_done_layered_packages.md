# Layered Packages

Regroup the code into three packages, `@/shared`, `@/core` and `@/web`, and check the dependencies between layers with lint rather than package boundaries. Generic templates live in `@/shared/core/<layer>`, and this project's code in `@/core/<layer>`. This comes before moving the authorization engine to `@/shared`, which gets its own plan.

```text
@/web                     UI
@/core/app/{server,client}  this project's application: subscription hub, access control
@/core/infra              this project's infrastructure (none yet; a persistent store goes here)
@/core/domain             this project's domain: aggregates, process managers, read models, policy
@/shared/core/app/{server,client}  generic application: command bus, process runner, replica
@/shared/core/infra       generic infrastructure: the event store contract and the in-memory store
@/shared/core/es          the event sourcing core
@/shared/{fn,type}        utilities
```

## Decisions

- **Packages:** `packages/shared` (`@/shared`), `packages/core` (`@/core`) and `packages/web` (`@/web`). `@/domain`, `@/server` and `@/client` are removed. `@/shared` stays its own package so that it can be taken to other projects.
- **Placement:** a module goes to `@/shared` when it knows nothing of this project's aggregates:
  - `EventStore` (contract and `createMemoryEventStore`) → `@/shared/core/infra/EventStore`.
  - `CommandBus`, `ProcessRunner` → `@/shared/core/app/server`.
  - `Replica` → `@/shared/core/app/client`.
  - `Subscriptions` and `AccessControl` read the domain's indexes, so they go to `@/core/app/server`, with the integration test `flow.spec.ts`.
  - `packages/domain/src/*` → `@/core/domain/*`.
  - `@/core/infra` and `@/core/app/client` have no modules yet; their rules are in place for when they do.
- **Boundaries:** `eslint-plugin-boundaries` runs as an oxlint JS plugin, with `eslint-import-resolver-typescript` so that `@/…` paths are resolved. Checked to work with oxlint 1.97.0 and boundaries 7.4.5. JS plugins are alpha in oxlint, so the config uses the v7 syntax (`boundaries/dependencies`, `policies`) and the versions are pinned. The same config turns on oxlint's `import/no-cycle`, which also follows `@/…` paths. Test files may use every element of `@/shared` and `@/core`, as the integration test drives a server and replicas together; dependency-cruiser is not added until a graph or unused-module report is needed.
- **Allowed dependencies** (every element may also use itself and `@/shared/{fn,type}`):

| From | May use |
| --- | --- |
| `shared/core/es` | — |
| `shared/core/infra` | `shared/core/es` |
| `shared/core/app/server` | `shared/core/es`, `shared/core/infra` |
| `shared/core/app/client` | `shared/core/es` |
| `core/domain` | `shared/core/es` |
| `core/infra` | `core/domain`, `shared/core/es`, `shared/core/infra` |
| `core/app/server` | `core/domain`, `core/infra`, `shared/core/es`, `shared/core/infra`, `shared/core/app/server` |
| `core/app/client` | `core/domain`, `shared/core/es`, `shared/core/app/client` |
| `web` | everything above |

## Steps

- [x] Move the modules with `git mv`, merge `domain`, `server` and `client` into `packages/core`, and update package manifests, tsconfig paths and references, imports, and the vitest include. Lint, unit tests and e2e pass.
- [x] Add the boundaries rules to the oxlint config and the lint script; check that a forbidden import fails lint.
- [x] Documents: the layout and a layer diagram in the architecture document. TODO and the glossary name no package paths.
