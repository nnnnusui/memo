# Web Prototype

Add a provisional web frontend, `@/web`, that shows the domain model working in a browser before there is a network server. The page runs the command bus, the in-memory event store and the process runner in the page itself, and connects two clients to them, so concurrent editing, prediction and convergence can be seen side by side.

## Technology

Taken from the NUI packages of legacity_util (`main-nui`, `shared-web`), leaving out what a single prototype page does not need yet (lingui, filesystem routing, typia, bundled icons).

| Concern | Choice |
| --- | --- |
| UI | Solid 2 (`solid-js`, `@solidjs/web`) |
| Build | Vite 8 with `@solidjs/vite-plugin` in client mode: `src/App.tsx` rendered in `src/Document.tsx`, built to a static `dist/client` |
| Style | Tailwind CSS 4 (`@tailwindcss/vite`), with `clsx` and `tailwind-merge` behind a `cn` helper |

## Steps

- [x] Package `packages/web`: `package.json` with `dev`, `build` and `lint`, `vite.config.ts`, `tsconfig.json` referencing the packages it uses, and a root `dev` script.
- [x] In-page server: the bus, the memory store and the cross-section move runner, with a log of every stored event that a client can replay and follow, and a delay on dispatch to imitate the network.
- [x] Client workspace: one replica per stream, the piece text of confirmed events and pending commands, a send queue that can be paused (offline), and the text edit expressed as commands from a diff of the visible text.
- [x] UI: two client panes over the same section, each with a text editor whose draft is committed on idle and on blur, the text with its links highlighted, a button that links the selection to a new term, and the pending count; a server pane with the event log.
- [x] Tests for the diff that turns an edit into commands; update the architecture document, the TODO and the Readme.

## Decisions Made in This Plan

- The draft is the editor's text. It is committed as commands computed against the text it started from, not the current one, since the commands refer to characters by ID and stay valid when other edits arrive meanwhile.
- Entities and links are predicted like sections, through a replica per stream, so a new term shows at once.
- The latency applies to the first read too. Events in transit are delivered in the order they were stored, even when the latency is lowered meanwhile; a timer per delivery let a later one overtake.
- The dev server listens on `0.0.0.0`: `localhost` resolved to `::1` only, which the dev container's port forwarding could not reach.
- Browser tests use Playwright, with Chromium installed in the dev container image.
- `@solidjs/diagnostics` is a dev dependency, as in legacity_util, since the plugin's `diagnostics` option needs it.

## Test Cases

- `pnpm lint` and `pnpm test` pass at the root.
- `pnpm --filter @/web build` emits `dist/client`.
- `Workspace.spec.ts`: two clients on a seeded local server read the note, see each other's edits, converge after one was offline, and drop a rejected command.
- The dev server serves the page and every module without errors, and the page logs no console errors.
- `e2e/prototype.e2e.ts` in Chromium: typing in one pane shows in the other; the caret stays after the same character when the other pane's edit arrives; text being composed by an IME is committed only when the composition ends; an offline pane converges with the other once it is back online; a selection linked to a new term is highlighted in both panes.

## Results

- `pnpm lint` exits 0 with no warnings, `pnpm test` passes 43 tests (11 new in `@/web`), and `pnpm --filter @/web build` emits `dist/client/index.html` with its assets.
- `pnpm test:e2e` passes all 5 browser tests. They ran in a container without the dev container's system libraries, loaded from extracted Debian packages; the updated dev container image itself was not built here.
