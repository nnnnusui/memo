# Core Domain Model

Write the first version of the data model from [requirements](../requirements.md) as pure TypeScript: the event sourcing core, the four aggregates (Section, Document, Entity, Link), the cross-section move as a process manager, and client prediction by rebasing pending commands. Everything runs in memory and is checked by tests; there is no server, store, or UI yet.

## Steps

- [x] Development environment: `.devcontainer` with Node.js and pnpm, `package.json`, `tsconfig.json`, vitest and oxlint, with `pnpm lint` and `pnpm test`.
- [x] Event sourcing core: vendor `core/es` from legacity_util with the type utilities it needs, and add `causationId` and `correlationId` to the metadata.
- [x] Text model: pieces, character references, and placement as pure functions (insert after a character, remove a range, move a range, resolve the visible text), with removed ranges kept as tombstones.
- [x] Section aggregate: commands and events for writing text, removing, moving within the section, and placing and removing ranges for moves across sections.
- [x] Entity, Link and Document aggregates.
- [x] Cross-section move as a pure process manager, with an in-memory runner.
- [x] Client replica: confirmed state plus pending commands, rebased when server events arrive.
- [x] Update `.agent-config.yaml` with the chosen toolchain and re-run install.

## Decisions Made in This Plan

- One package at the repository root for now. It is split into packages when the server and the web client are added.
- Piece text is recorded in the event that writes it (`textWritten`). The section state holds only placement, never text; a piece index read model resolves piece IDs to text.
- An insert after a removed character stays valid: removed ranges stay in placement as tombstones. A range moved to another section is a tombstone that records the target section.

## Test Cases

- Typing, removing and moving within a section produce the expected visible text.
- Concurrent inserts after the same character, and an insert after a character removed concurrently, are accepted and give the same result on every replica.
- A cross-section move places the range in the target before removing it from the source, and a retried command is ignored.
- A client's displayed state equals the server state once all its pending commands are confirmed, and pending commands rejected by the server are dropped.

## Results

- `pnpm lint` passes with no warnings, and `pnpm test` passes 64 tests, run in the dev container image.
- Every test case above is covered by `src/app/flow.spec.ts` and `src/domain/text/Placement.spec.ts`.
- Command payloads are not validated at run time yet; it is in [TODO](../TODO.md).
