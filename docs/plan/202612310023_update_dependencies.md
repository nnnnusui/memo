# Update dependencies

## Intent

Bring every dependency to its latest release, first of all Solid 2.0.6, whose diagnostics the next plan works through.

## Decisions

- **Packages that require each other move together:** Solid with its web renderer and diagnostics, and TypeScript 7.1 with ttsc and Typia, whose native transforms are built against its internals.
- **A version keeps the form of its range:** what is pinned stays pinned, and what has a caret keeps it.
- **Playwright moves with the browser of the dev container,** as each release runs only its own build of Chromium. The container has to be rebuilt after the merge; until then the browser tests need `npx playwright install chromium` with a `PLAYWRIGHT_BROWSERS_PATH` that can be written to.

## Out of Scope

- pnpm, which the [architecture](../ARCHITECTURE.md) pins.
- Warnings of Solid in the browser, which have a plan of their own.

## Steps

1. [x] Solid 2.0.6.
2. [x] TypeScript 7.1, ttsc and Typia.
3. [x] The lint tools: Oxlint and what the lint plugin uses.
4. [x] Playwright, with the browser of the dev container.
5. [ ] The rest: Vite, the types of Workers and hkt-core, and the transitive dependencies within their ranges.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | `pnpm lint`, `pnpm test`, `pnpm test:lint-plugins` | All pass, with as many specs as before (540 in `pnpm test`) | |
| T2 | `pnpm test:e2e` | All 87 pass | |
| T3 | `pnpm test:storybook` | All 4 pass | |
| T4 | The builds of `@/web`, `@/worker` and `@/storybook` | All are built | |
| T5 | `pnpm outdated -r` | Nothing is listed | |

## Pending Checks

None.
