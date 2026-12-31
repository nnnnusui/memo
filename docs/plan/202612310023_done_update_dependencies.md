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
5. [x] The rest: Vite, the types of Workers and hkt-core, and the transitive dependencies within their ranges.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | `pnpm lint`, `pnpm test`, `pnpm test:lint-plugins` | All pass, with as many specs as before (540 in `pnpm test`) | Pass (steps 1 to 5). In step 5, `answers the changes of the body by actor` of `@/worker` failed once in `pnpm test`, and once in 6 runs with every core busy; it passed in the 5 full runs and 28 runs of its file that followed. It passed in 36 runs with the old versions too, so that the update has no part in it is likely, not shown |
| T2 | `pnpm test:e2e` | All 87 pass | Pass (steps 1, 2 and 5) |
| T3 | `pnpm test:storybook` | All 4 pass | Pass (steps 1 to 5) |
| T4 | The builds of `@/web`, `@/worker` and `@/storybook` | All are built | Pass (steps 1 to 5) |
| T5 | `pnpm outdated -r` | Nothing is listed | Pass (step 5) |

## Pending Checks

None.
