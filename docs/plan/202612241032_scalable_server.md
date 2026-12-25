# Scalable server

## Intent

Split the server so that commands, queries and notifications (the WebSocket server) each scale on their own, with
projectors and snapshots kept and updated by processes of their own. This plan gathers the decisions the split needs;
each is settled here before its implementation is planned.

```text
client ──command──▶ Command ×N ──append──▶ Event store ──▶ Projector, process runner (updating processes)
   ▲                                            │                 │
   ├──── catch-up ◀── Query ×N ◀────────────────┼── snapshots, read models
   └──── live ◀────── Notification ×N ◀─────────┘
```

## Decided

- **Authorization reads `Access` per ID, at its latest,** with no index of every ID in one process
  ([Access per ID](202612241031_done_access_per_id_with_parent.md)).
- **The gap between a decision and the append is allowed,** so the command side needs no authorization version shared
  across instances.

## Open

What each part needs settled, roughly in the order to settle them: the first two change most of the others.

| Area | Decision |
| --- | --- |
| Target | Node.js processes scaled out first, or Cloudflare with a Durable Object per aggregate, which takes the place of the command and notification split |
| Event store | The persistent store; whether events get a global position across streams, for checkpoints and catch-up, and how it is assigned |
| Delivery | How other processes learn of appended events: polling the store, LISTEN/NOTIFY, or a broker; at least once, or with gaps that clients repair |
| Command | Stateless instances with optimistic retries, or streams routed to an instance that keeps them in memory; HTTP, or through the WebSocket gateway |
| Idempotency | An index of idempotency keys, since a stream loaded from a snapshot no longer holds every event to search |
| Query | What it answers: streams from a snapshot and the events after it, discovery queries, the relation graph, the label search |
| Catch-up and live | How a stream read from the query side hands over to the live one at a revision, with no gap and no duplicate |
| Notification | Fan-out by a topic per stream; how discovery queries learn their answers changed, as projectors announcing them in place of recomputing after every event |
| Projectors | Which read models they keep, where, with the checkpoint written in the same transaction; one instance each by a lease, or partitioned; waiting for a position to read one's own writes |
| Process managers | Where the process runner and the name derivation run; their state stored, or rebuilt from the events of each correlation |
| Snapshots | Of aggregates, for commands, or of streams, for clients' first reads; made inline every N events or by a process; dropped when `apply` changes, by a schema version; with old events moved to cold storage |
| Shared state | The guest registry and sessions in a store every instance reads |
| Deployment | One build started in a role by a flag, or packages per role; all roles in one process for local development |
| Revokes | How a revoke on a scope reaches the deliveries of what is under it, left out of the first step |
