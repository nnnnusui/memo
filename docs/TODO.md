# TODO

Remaining work, grouped by area: features, UX, infrastructure, and the server.

## Feature

- Deleting an annotation.
- Choosing an `Access` other than the followed one as an ID is created, such as for a private memo.
- Listing the workspaces of a user, by the accesses that grant them a role.
- Granting roles to a group of users, once it is decided how its members are known to a decision.
- Mentions that name where they are, such as the memo a topic is mentioned in, besides the text of the span.
- Filters of the candidates of a span and of the lists by kind, replacing the default kinds left out.
- Relations composed of others, such as 叔母 as a sister of a parent, and the transitive closure of a relation, such as 祖先.
- Qualifiers on aliases (language, abbreviation, full name) and on relations, such as a period of validity, with a link as a link end.
- Saving a relation map's choices as a view of its own.
- The draft layer of the client: ephemeral sync of text being typed to other viewers. The web prototype commits a draft on idle, on blur and when the caret is moved; the final commit rules are open.
- Web UI beyond the prototype: tags, and moving text.
- Documents: embedding an existing section elsewhere, moving blocks, and setting the kind of a line from the UI; editing across blocks, as recorded in the requirements' open questions.
- Read models: backlinks, the tag hierarchy, search.
- Readable history: edit sessions and diffs.

## UX

- Switching between a view mode and an edit mode.
- Undo and redo through the model in the editable view, whose browser undo is off.

## Infra

- A persistent event store behind the `EventStore` contract, and snapshots.
- A durable outbox, written with the events, and retried by itself rather than when the next events are stored.
- Persist the copies of the query side, or build them from the stored events when a server starts over a store that already holds them.
- Retry the access effects of stored events that failed or were never sent, such as after a crash between a domain event and its assignment, or partway through a reassignment, from the events and their idempotency keys.
- Build the index of assignments from the stored events when a server starts over a store that already holds them.
- Store process manager state durably, or rebuild it from the events of each correlation.
- Build the name index of derived names from the stored events when a server starts over a store that already holds them.
- Index placement for long text chunks; lookups are linear scans now.

## Server

- A server that serves commands and event subscriptions over WebSocket, on Node.js first, then on Cloudflare Workers with a Durable Object per aggregate.
- Connect the web prototype to the network server in place of `LocalServer`.
- Send subscriptions and watches in batches, as one request at a time makes chained reads, such as a relation map, wait one round trip each.
- A server-side projection of the relation graph, so a map reads its edges in one answer instead of the links of every relation and the streams up to each subject.
- A read model of referents by label and alias for picking candidates, in place of reading every referent of the workspace while the annotate panel is open.
- Authentication: actors from authenticated connections, in place of the names of the prototype's clients, with the signed-in session in an `HttpOnly` cookie. The guest registry keeps its guests in the persistent store, so a guest's token outlives a server restart.
