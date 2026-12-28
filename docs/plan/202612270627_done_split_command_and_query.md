# Split Command and Query

## Intent

Split the server into packages that share no store, so that each side can later run as Durable Objects of its own
([Scalable server](202612241032_done_scalable_server.md)). The command side decides and stores events; the query side
answers every read from a copy it builds of the events it is sent. This plan does the split in memory: `LocalServer`
runs both sides in the page, and the UI behaves as before. Cloudflare gets plans of its own.

```text
client ──command──▶ @/command ── store ──outbox──▶ EventSink ── copies ── @/query ──events, answers──▶ client
                    └──────────────── @/server: puts the two together ────────────────┘
```

## Decisions

- **Three packages in place of `@/core/app/server`,** one per side and one that puts them together. This replaces the
  decision of [Layered packages](202612160202_done_layered_packages.md) to keep the server in `@/core` with lint alone
  between its parts: the sides are to be deployed apart, so what each may depend on is stated by its package, and lint
  checks it as before.

  | Package | Contents | May use |
  | --- | --- | --- |
  | `@/command` | `startCommandSide`: the command bus with access control, the processes, the derived names and the outbox | `@/core` but the client, `@/shared` but the client |
  | `@/query` | `createQuerySide`: the copies of the streams, `canRead`, the discovery index, subscriptions and watches | `@/core` but the client, `@/shared/core/{es,authz}` |
  | `@/server` | `startLocalServer`: both sides over an in-memory store, and the guests | `@/command`, `@/query`, and what they use |

  Neither side uses the other, and the web uses `@/server` only.
- **Strict CQRS:** the query side never reads the store of the command side, and the command side answers no read. What
  a command is decided by, such as an `Access` or another aggregate in a `check`, the command side reads from its own
  store, as a decision needs the latest.
- **`EventSink` is the one contract between the sides,** in `@/shared/core/es/runtime`: `receive(events)` takes stored
  events, each stream in revision order, at least once. The receiver skips what it holds and refuses a gap before it
  takes anything of the batch, so a batch sent again is never half applied.
- **The outbox sends in the order the events were stored,** one batch at a time, and keeps a batch until the sink
  accepts it; one refused is sent again, before the later ones, when the next events are stored. In memory it follows
  the store; a durable one is written with the events.
- **Reads are decided by the copies of the query side:** `canRead` stays in `@/core/authz`, over the assignments and
  accesses as copied. A revocation therefore takes effect on reads once it arrives, not as it is stored.
- **The assignment index is the command side's,** for whom a reassignment goes on to. The query side reads the access an
  ID names from its copy of the assignment.
- **The messages to a client are a contract in `@/core/app/common`** (`ServerMessage`, `Connection`), as the client uses
  them without the query side.

## Steps

- [x] Update the decisions of the scalable server to strict CQRS: a Projection DO per ID on the query side.
- [x] Add `EventSink` and the outbox to `@/shared`, and move the client's messages to `@/core/app/common`.
- [x] Add `@/command`, `@/query` and `@/server`, move the modules and their specs, and remove `@/core/app/server`; the
  web uses `@/server`.
- [x] Check the boundaries of the new packages with lint, and that a forbidden import fails.
- [x] Update the architecture, the glossary, the requirements and the TODO.

## Test Cases

- The outbox sends batches in order, and sends a refused one again before the later ones.
- The query side skips events it holds, refuses a gap without taking any of the batch, and withholds a stream until its
  own copies let the actor read it.
- The specs of the subscription hub pass over both sides; `pnpm lint`, `pnpm test` and `pnpm test:e2e` pass.
