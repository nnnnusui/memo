# Architecture

The domain is pure TypeScript: each aggregate is a `handle` (command to events) and an `apply` (event to state), built with the event sourcing core in `src/core/es`. Around it, the server side stores events and runs process managers, and the client side predicts its own commands until the server confirms them. Everything runs in memory for now; the design and its open questions are in [requirements](requirements.md).

```text
client                         server
Replica ──command──▶ CommandBus ──▶ aggregate.handle ──▶ EventStore.append
   ▲                                                         │
   └────────────── stored events (subscribe) ◀───────────────┤
                                      ProcessRunner ◀────────┘ (sends follow-up commands)
```

## Layout

A pnpm monorepo under `packages/*`. Packages are named `@/<name>` and imported by path, such as `@/shared/core/es/DomainEvent`; each package's `tsconfig.json` maps these paths to the sources and references the packages it uses.

| Package | Contents | Depends on |
| --- | --- | --- |
| `@/shared` | `core/es`: the event sourcing core, taken from legacity_util `packages/shared/src/core/es` with `causationId` and `correlationId` added to the metadata. `core/es/runtime`: the types both sides use to carry commands and events (`AnyCommand`, `StoredEvent`, `AnyAggregate`, process inputs). Type utilities and `uuidv7` | — |
| `@/domain` | IDs; `text`: pieces and placement as pure functions; the aggregates (`section`, `document`, `entity`, `link`); `move`: the cross-section move as a pure process manager; `readModel`: the piece index; `aggregates.ts`: the registry by stream kind | `@/shared` |
| `@/server` | The event store contract with an in-memory store, the command bus, the process runner, and the integration test | `@/shared`, `@/domain` (and `@/client` for the test) |
| `@/client` | The replica: confirmed state plus pending commands | `@/shared` |

## Data

- **Text** is pieces plus placement. A piece is written once by `textWritten` and never changes. A section's state is only its placement: ranges of pieces, each visible, removed, or moved out to another section. Removed and moved-out ranges stay as tombstones, so every character a command can refer to is still found.
- **Characters** are referred to as piece ID plus code point offset. Commands use these, never offsets into the section, so a command keeps its meaning when others are accepted before it; the server orders the commands of each section, so no CRDT merge is needed.
- **Links** are the one structure for annotations, marks, tags and relations: a source and a target, each an entity, a document, or a text span, plus a free-text kind.
- **Entities** have a kind, a label, a note, and aliases with their own IDs.

## Flow

- **Command bus:** loads the aggregate from its stream, handles the command, and appends the events with `causationId` set to the command ID. A command whose events are already stored is answered with those events, so retries take effect once. `expectedRevision` is checked only when a command carries it.
- **Process runner:** feeds stored events to a process manager and sends the commands it returns, with IDs derived from the process, so a resent command is recognized. Rejections are fed back as inputs.
- **Cross-section move:** `beginMoveOut` in the source records the visible spans; the process places them in the target (`placeRange`), then turns them into forwarding tombstones in the source (`completeMoveOut`). If the target rejects, the source is unchanged.
- **Replica:** the displayed state is the confirmed state with the pending commands handled on top. Server events advance the confirmed state and drop the commands they confirm; a rejected command is dropped. A replica reads its stream before following new events, and refuses a gap in versions.

## Development

The dev container in `.devcontainer` provides Node.js 24, pnpm, and the GitHub CLI (`gh`). At the root, `pnpm lint` runs `tsc -b` and oxlint in every package, and `pnpm test` runs every package's tests in one vitest run. Type tests (`expectTypeOf`) are checked by `tsc -b`, since the spec files belong to each package's project.

pnpm is pinned to 10.32.1: later 10.x versions reject `@/<name>` as a dependency name.
