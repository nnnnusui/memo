# Web on Durable Objects

## Intent

Connect the web to `@/worker` in place of the server inside the page, by the decisions of the
[scalable server](202612241032_done_scalable_server.md), so what is written outlives the page. `@/worker` first gets what
the page's server does and it does not: what follows from events across aggregates, subscriptions and discovery queries.

```text
browser ─POST /command──────────▶ Aggregate DO(id) ─effects─▶ other Aggregate DOs
        ─POST /subscribe, /read─▶ Fanout DO(id), then Projection DO(id)
        ◀─WebSocket─ Realtime DO(connection) ◀─push─ Fanout DO(id) ◀─publish─ Projection DO(id) ◀─events─ Aggregate DO(id)
                                                                              ─references─▶ Projection DO(id referred to)
```

## Decisions

- **A process manager runs in the effects lane of the Aggregate DO whose event starts it,** not in a DO of its own: every
  later input of the two there are is the answer to a command they sent. The lane keeps the event until the process ends,
  and one run again repeats its commands with the same idempotency keys, so it needs no state in storage.
- **The text of moved pieces goes with the command that places them,** from the DO that starts the move, and is kept beside
  the events, which name pieces only. The Projection DO gets it with the events.
- **A name is derived by the Aggregate DO of the document:** each text chunk sends it its first line when that changes, and
  it sends the referent the name its blocks and those lines give.
- **An Aggregate DO keeps the IDs that follow its ID,** told by each as it is assigned or follows another.
- **References are found from the states of the referring stream** before and after the events, and sent with its revision
  from a table written with the state, so the receiver keeps the latest of each whatever the order. A text chunk passes
  the links on text moved out of it on to where the text went, which settles the open question on moved text.
- **`chunksOfPiece` goes:** the chunk a link names and the tombstones there lead to where its text is
  (`Placement.trail`), so no index by piece is needed.
- **A topic is named `<kind>:<id>`,** a stream by its aggregate's kind and a discovery query by its own, so both are
  subscribed to, decided and read alike.
- **The Fanout DO keeps for each subscription whether it may be read,** decided on subscribing and again on each change of
  the assignment or the access, which it is told at least once. A push asks nothing.
- **A subscribe answers with the projection,** read once the subscription is held, so catching up takes one round trip.
- **A client's own command is confirmed by its answer** as well as by its event, as a projection shows no single event. It
  also names the latest commands it holds, so an edit is not shown twice until the answer arrives.
- **Guests need no registry:** the ID of a guest is a hash of their secret token, so it is the same wherever it is asked.
- **The pages keep the workspace they made** in `localStorage`, and make one with the samples when there is none, or the
  server does not know it.
- **`LocalServer` stays for the specs,** which run many clients in a few milliseconds.

## Steps

- [x] Command side: followers, processes, derived names and guests.
- [x] What both ends share: topics, a replica that takes a projection, and mentions found by the trail.
- [x] Query side: references, the Fanout and Realtime DOs, and the HTTP entry for them.
- [x] Web: the client of `@/worker`, the pages on it, and the development and browser tests with both servers.
- [x] The architecture, the Glossary, the Readme and the TODO.

## Test Cases

- A document given another access takes its text chunks with it, and a revoked reader is told to forget them.
- A move between text chunks ends, with its text and its links readable in the target.
- A section goes with its embed, and is named by the first line of its body.
- A subscriber gets each later event, a gap is read again, and a client that was cut off catches up.
- Every browser test of the prototype and the notebook passes over the worker, and a reload shows what was written.
