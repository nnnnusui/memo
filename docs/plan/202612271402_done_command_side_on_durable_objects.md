# Command Side on Durable Objects

## Intent

Run commands and the reads of one ID on Cloudflare's runtime, locally: the first part of the
[scalable server](202612241032_done_scalable_server.md). An Aggregate DO stores and decides, its outbox sends, and a
Projection DO answers. The web keeps `LocalServer` until subscriptions run on Durable Objects too, which gets a plan of
its own with the Fanout and Realtime DOs.

## Trial

Tried apart from this repository on 2026-12-27, with an Aggregate DO running `createCommandBus` over SQLite and a
Projection DO fed by an outbox:

| Question | Result |
| --- | --- |
| Do the tools fit this workspace? | `@cloudflare/vite-plugin` 2.2.3 with Vite 8.4, and `@cloudflare/vitest-plugin` 1.13.2 with Vitest 5.1. `@cloudflare/vitest-pool-workers` is its old name and stops at Vitest 4 |
| Do the validators Typia writes run in workerd? | Yes, through `develop/typia.ts` as it is, in development, tests and the build |
| Do events outlive an instance? | Yes, over `evictDurableObject` and over a restart of the development server |
| Does the outbox outlive a receiver that fails? | Yes: entries stay, over an eviction too, and an alarm sends them once it recovers |
| Do commands sent at once to one ID lose any? | No: 50 of 50 accepted, by the bus's retry on a revision conflict |
| How long does it take? | Tests 5 s, the development server about 10 s to its first answer; a fresh checkout first builds Typia's transform for about two minutes |

Not covered: latency between DOs, limits, and eviction and placement in production, which need a deployment.

## Decisions

- **Development runs on workerd, through the Vite plugin,** rather than on a stand-in for the DOs, as restarts, alarms
  and transactions are what is to be tested. `LocalServer` stays for fast tests and for the prototype.
- **Configuration is `cloudflare.config.ts`,** with the `cf` package, as the Vite plugin no longer reads Wrangler's
  files. Its `exports` map names the DO classes and their storage, in place of migrations.
- **A package `@/worker`** holds the Worker, the DO classes and their SQLite adapters. `@/command` and `@/query` stay
  free of the runtime's APIs. Its tests run in workerd as a Vitest project of their own.
- **The stored events are the outbox:** each consumer has its place in them, so an append writes the events and sets the
  alarm in one `transactionSync`. One spec of the `EventStore` contract runs over it and over the in-memory store.
- **The bus loads its own ID from SQLite and other IDs by RPC,** through a function it is given: what an `authorize` or
  a `check` reads of another aggregate comes from its Aggregate DO, at its latest.
- **Effects are sent at once, and by the alarm if that fails:** a command answers after one attempt to send its outbox,
  so the sender's next command finds what it led to, such as the `Access` of a new workspace, unless a receiver was
  down. The assignment of the ID itself is stored in its own DO, with the event.
- **A refusal crosses RPC as a value, not an exception,** as workerd reports an exception thrown over RPC as uncaught
  even when the caller catches it.
- **Commands to assignments are refused over HTTP,** until an Aggregate DO keeps the IDs that follow its ID: what follows
  a reassigned ID would stay readable by the members of its former access.
- **The alarm handler catches every failure and sets the next alarm itself,** with a growing delay, as Cloudflare stops
  after six retries.
- **Snapshots are the work of each DO, not of a process apart:** the Aggregate DO writes one when a load had to apply N
  events since the last, and the Projection DO holds its state at a revision, written as events arrive. Each has a
  schema version: an Aggregate DO rebuilds from its events, and a Projection DO reads them from its Aggregate DO again.
  A row holds 8 MB at most, so a state larger than that is split.

## Steps

- [x] `@/worker` with its configuration, a Vitest project in workerd, boundaries, and scripts to run it.
- [x] The SQLite event store with its outbox, and the shared spec of the `EventStore` contract.
- [x] The Aggregate DO: the command bus with access control, reads of other IDs by RPC, and effects through the outbox.
- [x] The Projection DO: its state at a revision, deciding who may read it, and sending again from a revision.
- [x] The HTTP entry for commands and reads, with the actor fixed for development until there is authentication.
- [x] Snapshots with a schema version in the Aggregate DO.
- [x] The architecture, the Readme and the TODO.

## Left to Later Plans

- The process managers and derived names as DOs, and the IDs that follow an ID kept by its Aggregate DO.
- Inbound references, the Fanout and Realtime DOs, and the web on them in place of `LocalServer`.
- Authentication, the guests, and a deployment.

## Test Cases

- A command accepted before an eviction is found after it, and one sent again with its idempotency key takes effect once.
- A failed receiver gets every event once it recovers, in order, and a gap is refused and filled.
- A new workspace's owner can send the next command at once, and a reader without a role reads nothing.
- A snapshot of an older schema version is rebuilt, and gives the state the events give.
