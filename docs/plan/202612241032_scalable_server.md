# Scalable server

## Intent

Run the server on Cloudflare with each aggregate as a service of its own: a Durable Object per ID persists and runs
its aggregate, and K2 carries domain events to whatever reads across aggregates. The application holds only weak
consistency between aggregates, so nothing waits on two of them at once. This plan gathers the decisions the move
needs; each is settled here before its implementation is planned.

```text
client ─HTTP command─▶ Worker ─RPC─▶ DO(id): its streams in SQLite, idempotency, snapshots, outbox
   ▲                                   │
   │ WebSocket, live                   ├── push ───────▶ Session DO, one per connection
Session DO ◀───────────────────────────┘                 (best effort: a replica refills a gap from the DO)
   ▲ answers                           └── outbox ─▶ event feed (K2) ─▶ projectors, process managers,
   └──── read models (D1, query DOs) ◀──────────────────────────────────  name derivation
```

## Decided

- **A Durable Object per ID persists and runs its aggregate,** with its events in its own SQLite: the domain stream
  and the access stream of the ID (`access:<id>`) side by side, so a command, the access it attaches, its idempotency
  record and its outbox entry are written in one transaction. The DO is the source of truth; its revisions are per
  stream, and nothing needs a position across streams.
- **K2 carries domain events across aggregates,** as a delivery log, not a store: at least once, deduplicated by event
  ID and ordered by revision per stream by each consumer, which refills a gap from the DO. The DO writes an event to
  its outbox in the transaction that appends it, and sends it once committed, again until K2 stores it.
- **The event feed is a port** that the outbox sends through and the consumers read from, so K2 can be replaced, such
  as by Queues or by notifying readers to pull from the DO, if its beta limits get in the way.
- **Live delivery is a push from the DO to the Session DO of each connection that subscribes,** decided by `canRead`
  at each push, apart from the feed: it is best effort, as a replica refuses a gap and reads it again from the DO.
- **Aggregates are consistent with each other only eventually:** authorization reads the access of ancestors, and a
  `check` reads other aggregates, at whatever state they answer with. The gap between a decision and the append is
  allowed, so no authorization version is shared.
- **Authorization reads `Access` per ID, at its latest,** with no index of every ID in one process
  ([Access per ID](202612241031_done_access_per_id_with_parent.md)).

## To Verify

What the pages read so far do not say, to check before the implementation is planned:

- That a DO handles the requests to one ID one at a time, with `transactionSync` atomic, by input and output gates.
- The storage limit of one DO, and how alarms retry.
- That a DO can `send()` to K2 through a binding, as a Worker can.
- How K2 consumers keep their place: whether a subscription can be started at a point other than `earliest` and
  `latest`, beyond acknowledging batches.

## Open

| Area | Decision |
| --- | --- |
| Feed streams | One K2 stream for every domain event, or a few by use, within the limit of 20 streams per account |
| Rebuilds | How a projection is built anew beyond K2's retention of 30 days at most: a list of every ID, in D1 or kept by a projector, to read each DO from |
| Ancestors' access | How a DO follows the access of its ancestors: pushed by the ancestor, which keeps its children; asked by revision when deciding; or cached with a lifetime. Decides how fast a revoke reaches what is under its scope |
| Read models | Lists and searches in D1; answers that are watched in a DO per query key, which pushes changes to the Session DOs watching them |
| Process managers | Consumers of the feed calling the DOs with idempotency keys, as the process runner does now; where their state is kept |
| Snapshots | Inside each DO, every N events, dropped when `apply` changes, by a schema version; old events moved to R2 |
| Checks | Writing down that a `check` that reads another aggregate decides on the state it is answered, a best effort |
| Shared state | The guest registry and sessions, in a DO or in D1 |
| Development | `LocalServer` reshaped as an in-memory stand-in for the DOs and the feed, or development on wrangler and Miniflare |
