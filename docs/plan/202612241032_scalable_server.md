# Scalable server

## Intent

Run the server on Cloudflare with each aggregate as a service of its own: a Durable Object per ID persists and runs
its aggregate, and tells the other objects what they need of its events, so the application holds only weak
consistency between aggregates and nothing waits on two of them at once. This plan gathers the decisions the move
needs; each is settled here before its implementation is planned.

```text
client ─HTTP subscribe─▶ Worker ─RPC─▶ Fanout DO(id): subscribers ─push─▶ Realtime DO, one per connection ─WebSocket─▶ client
client ─HTTP command─▶ Worker ─RPC─▶ Aggregate DO(id): its streams, idempotency, snapshots, outbox              command side
                                       └─ outbox → RPC, at least once
                                            ├─▶ Process DOs, one per correlation: cross-chunk moves, section removals
                                            ├─▶ the referent DO whose name its text derives
                                            └─▶ Projection DO(id), and those of the IDs it refers to ──────── query side
client ─HTTP read─▶ Worker ─RPC─▶ Projection DO(id): copies of its streams, snapshots, inbound references
                                       └─ publish{ events }, best effort ─▶ Fanout DO(id)
Access DO(accessId): grants ─outbox─▶ its Projection DO ─▶ the Projection and Fanout DOs that watch it
```

## Decided

- **Commands and queries are apart, down to their storage:** the command side, the Aggregate, Access and Process DOs,
  stores events and answers no read; the query side, the Projection, Fanout and Realtime DOs, answers every read from
  copies it builds of the events the outbox sends it, and never reads the command side. Reads scale and change apart
  from commands, for a copy of each stream and a read that may lag a command. The packages follow the same line
  ([Split command and query](202612270627_done_split_command_and_query.md)).
- **A Durable Object per ID persists and runs its aggregate,** with its events in its own SQLite: the domain stream
  and the assignment of the ID (`assignment:<id>`) side by side, so a command, the assignment of what it creates, its
  idempotency record and its outbox entries are written in one transaction. The DO is the source of truth; its revisions are per
  stream, and nothing needs a position across streams. A DO handles one event at a time, and writes with no `await`
  between them commit together, as Cloudflare documents.
- **Aggregates are consistent with each other only eventually:** authorization reads an `Access`, and a `check` reads
  other aggregates, at whatever state they answer with, as a best effort. The gap between a decision
  and the append is allowed, so no authorization version is shared.
- **Effects across aggregates go from DO to DO through an outbox:** written in the transaction that appends the
  events, sent in order by RPC once committed, and sent again from an alarm until the receiver accepts it. The sender
  catches failures and sets its alarm again, as an alarm stops after six retries. A receiver deduplicates by the
  idempotency key of the event and the effect, and takes each stream's effects in revision order.
- **The outbox is a port,** so a delivery log can be added behind it later, such as K2 for an archive or analytics.
  K2 is not on the path: its consumers only pull, so it needs polling.
- **A Projection DO per ID answers what is read of the ID,** from a copy of its streams with their snapshots. It takes
  each stream in revision order, skips what it holds, and refuses a gap, so the outbox sends again from there. It
  publishes events to the Fanout DO only once it holds them, so a projection read after a push is never older.
- **Inbound references are kept by the Projection DO referred to,** as an index of the application in its SQLite, apart
  from the domain's state, which holds references one way only; the referring aggregate's events update it as effects.
  They answer what the discovery queries answer now: a workspace its referents, a referent the links from it, to it
  and labeled with it, a text chunk the links selected in it, and a user their workspaces. A read starts from a
  user's workspaces and follows IDs down, so no DO needs listing, which Cloudflare offers no way to do; an index added
  later is built by walking down from the workspaces.
- **Subscribers are kept by a Fanout DO of the same ID, apart from the events:** the Projection DO holds only what
  is read, and the Fanout DO, found by the same ID in a namespace of its own, holds who subscribes, so a
  popular stream's fan-out runs beside its projection rather than in its thread. The Fanout DO keeps in its SQLite each
  connection with its actor, and each topic it subscribes to, a stream of the ID or an inbound reference index, with
  whether the reader was told to forget it, so the subscribers outlive its eviction, which no client could notice, as
  nothing would be pushed to show a gap. It drops a connection when its Realtime DO answers that it is closed. It keeps
  no events.

  ```sql
  connections   (connection TEXT PRIMARY KEY, actor TEXT NOT NULL, since INTEGER NOT NULL)
  subscriptions (connection TEXT NOT NULL REFERENCES connections ON DELETE CASCADE, topic TEXT NOT NULL,
                 forgotten INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (connection, topic))
  ```
- **An Access DO per `Access` holds its grants,** an Aggregate DO like any other, so no ancestor is followed: a
  decision reads the assignment in the Aggregate DO and the grants of the one `Access` it names, at its latest, by one
  call ([Access by reference](202612260634_done_access_by_reference.md)). A create reads the assignment of the ID it
  follows from that DO, to copy it and decide by it, so a new ID is decided from its first command on.
- **The Fanout DO decides `canRead` by the `Access` its ID names:** the Projection DO sends it the assignment, on
  creation and on a reassignment, at least once, and publishes its events alone, best effort, as a client finds
  a gap itself. While a Fanout DO has subscribers, it watches that `Access`: the Projection DO of the `Access` keeps its
  watchers in its SQLite, as subscribers are kept, and sends each change of grants to them, at least once and with its
  revision. The Fanout DO keeps the grants in memory, reads them again on waking, and then decides every
  subscriber again: it tells a reader who lost access to forget the topic, and one who regained it to read the
  projection again (`resume`), so revoked content does not wait for the next event to be forgotten.
- **Live delivery is a push from the Fanout DO to the Realtime DO of each connection that may read,** of four kinds:
  `events`, `forget`, `resume`, and `answerChanged` for an inbound reference index. Every event and every answer
  carries its revision, so a client finds a gap itself.
- **A Realtime DO only relays:** it holds the WebSocket of one connection and passes on what the Fanout DOs push,
  from the server to the client only. It keeps no subscriptions, no revisions and nothing in SQLite, so hibernation
  loses nothing.
- **A client subscribes and reads over HTTP, then catches up by itself:** it subscribes at the Fanout DO first,
  then reads its state at a revision (the projection), drops the pushed events at or before that revision and applies
  the later ones. A projection read after subscribing is at least as new as the stream was when the subscription
  began, so every later event is pushed. A gap in revisions, as a push is best effort, makes the client read the
  projection again by itself; only when that keeps failing is the reader asked to reload. The answers of discovery
  queries are subscribed to the same way, as the inbound references of a DO. Reading the projection is authorized at
  the Projection DO, by its copy of the assignment and the grants of the `Access` as the query side holds them.
- **The answers of discovery queries are not filtered by what the reader may read:** an answer names the IDs that
  refer to the DO, such as backlinks from other branches of the tree, whose access only their own DOs hold. A client
  subscribes to each ID it is given, and the Fanout DO of each decides whether its content is pushed and the Projection
  DO whether its projection is read, so an answer reveals no more than that an ID, a UUID, refers to what the reader
  may read.
- **A process manager runs in a DO per correlation,** such as one per move, with its state in its own SQLite.

- **Each DO writes its own snapshots,** with a schema version, so no process apart builds them, and development runs on
  workerd through Cloudflare's Vite and Vitest plugins
  ([Command side on Durable Objects](202612271402_done_command_side_on_durable_objects.md)).

## Remaining Work

- Replicas take a confirmed state at a revision, the projection, as well as events, and the client session catches
  up by subscribing, reading the projection and dropping the events it already holds, in place of the hub's catch-up.
- The Projection DO reads its projection: its snapshot and the events after it.
- The Aggregate DO keeps the IDs that follow its ID, for whom a reassignment goes on to.

## Open

| Area | Decision |
| --- | --- |
| Moved text | How a text chunk answers the links on text moved into it, which were selected in another chunk: asking the chunks it was moved from, or moving their inbound references with the text |
| Popular `Access` | When the reads of a workspace's `Access` by every command of the workspace call for a cache in the Aggregate DOs, invalidated as the Fanout DOs are |
| Search | The read models that cross the tree, such as full-text search, in D1, built by walking down from the workspaces |
| Fan-out | When pushes to many Realtime DOs from a popular Fanout DO call for a Realtime DO per workspace instead |
| Archive | When old events move from a DO to R2, by its alarm |
| Shared state | The guest registry and sessions, in a DO or in D1 |
