# Scalable server

## Intent

Run the server on Cloudflare with each aggregate as a service of its own: a Durable Object per ID persists and runs
its aggregate, and tells the other objects what they need of its events, so the application holds only weak
consistency between aggregates and nothing waits on two of them at once. This plan gathers the decisions the move
needs; each is settled here before its implementation is planned.

```text
client ─HTTP command, subscribe, read─▶ Worker ─RPC─▶ Aggregate DO(id): its streams, idempotency, snapshots, outbox,
                                                       │                    inbound references, subscribers
                                       ┌───────────────┤
                                       ├─ push, best effort ─────▶ Realtime DO, one per connection ─WebSocket─▶ client
                                       └─ outbox → RPC, at least once
                                            ├─▶ the DOs it refers to: their inbound references
                                            ├─▶ Process DOs, one per correlation: cross-chunk moves, section removals
                                            └─▶ the referent DO whose name its text derives
```

## Decided

- **A Durable Object per ID persists and runs its aggregate,** with its events in its own SQLite: the domain stream
  and the access stream of the ID (`access:<id>`) side by side, so a command, the access it attaches, its idempotency
  record and its outbox entries are written in one transaction. The DO is the source of truth; its revisions are per
  stream, and nothing needs a position across streams. A DO handles one event at a time, and writes with no `await`
  between them commit together, as Cloudflare documents.
- **Aggregates are consistent with each other only eventually:** authorization reads the access of ancestors, and a
  `check` reads other aggregates, at whatever state they answer with, as a best effort. The gap between a decision
  and the append is allowed, so no authorization version is shared.
- **Effects across aggregates go from DO to DO through an outbox:** written in the transaction that appends the
  events, sent in order by RPC once committed, and sent again from an alarm until the receiver accepts it. The sender
  catches failures and sets its alarm again, as an alarm stops after six retries. A receiver deduplicates by the
  idempotency key of the event and the effect, and takes each stream's effects in revision order.
- **The outbox is a port,** so a delivery log can be added behind it later, such as K2 for an archive or analytics.
  K2 is not on the path: its consumers only pull, so it needs polling.
- **Inbound references are kept by the DO referred to,** as an index of the application in its SQLite, apart from
  the domain's state, which holds references one way only; the referring aggregate's events update it as effects.
  They answer what the discovery queries answer now: a workspace its referents, a referent the links from it, to it
  and labeled with it, a text chunk the links selected in it, and a user their workspaces. A read starts from a
  user's workspaces and follows IDs down, so no DO needs listing, which Cloudflare offers no way to do; an index added
  later is built by walking down from the workspaces.
- **Live delivery is a push from the Aggregate DO to the Realtime DO of each connection that subscribes,** decided by
  `canRead` at each push, which also tells a reader who lost access to forget the stream. It is best effort: every
  event carries its revision, so a client finds a gap itself. The Aggregate DO keeps its subscribers in its SQLite,
  each the Realtime DO of a connection and its actor, so they outlive its eviction, and drops one when its Realtime
  DO answers that the connection is closed.
- **A Realtime DO only relays:** it holds the WebSocket of one connection and passes on what the Aggregate DOs push,
  from the server to the client only. It keeps no subscriptions, no revisions and nothing in SQLite, so hibernation
  loses nothing.
- **A client subscribes and reads over HTTP, then catches up by itself:** it subscribes at the Aggregate DO first,
  then reads its state at a revision (the projection), drops the pushed events at or before that revision and applies
  the later ones. A projection read after subscribing is at least as new as the stream was when the subscription
  began, so every later event is pushed. A gap in revisions, as a push is best effort, makes the client read the
  projection again by itself; only when that keeps failing is the reader asked to reload. The answers of discovery
  queries are subscribed to the same way, as the inbound references of a DO.
- **A process manager runs in a DO per correlation,** such as one per move, with its state in its own SQLite.
- **Authorization reads `Access` per ID, at its latest,** with no index of every ID in one process
  ([Access per ID](202612241031_done_access_per_id_with_parent.md)).

## Remaining Work

- Replicas take a confirmed state at a revision, the projection, as well as events, and the client session catches
  up by subscribing, reading the projection and dropping the events it already holds, in place of the hub's catch-up.
- The Aggregate DO reads its projection: its snapshot and the events after it.

## Open

| Area | Decision |
| --- | --- |
| Moved text | How a text chunk answers the links on text moved into it, which were selected in another chunk: asking the chunks it was moved from, or moving their inbound references with the text |
| Ancestors' access | How a DO follows the access of its ancestors: pushed by the ancestor, which knows its children from its inbound references; asked by revision when deciding; or cached with a lifetime. Decides how fast a revoke reaches what is under its scope |
| Search | The read models that cross the tree, such as full-text search, in D1, built by walking down from the workspaces |
| Snapshots | Inside each DO, every N events, dropped when `apply` changes, by a schema version, which projections are read from too; old events moved to R2 |
| Fan-out | When pushes to many Realtime DOs from a popular stream call for a Realtime DO per workspace instead |
| Shared state | The guest registry and sessions, in a DO or in D1 |
| Development | `LocalServer` reshaped as an in-memory stand-in for the DOs and their RPC, or development on wrangler and Miniflare |
