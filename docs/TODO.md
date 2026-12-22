# TODO

Remaining work, grouped by area: features, UX, infrastructure, and the server.

## Feature

- Deleting an annotation.
- Sharing one memo: roles are granted on documents, while the label of a memo, as of any referent, is in its workspace's scope, so a reader granted only its text does not see the memo in the list. Grant roles on a referent, as on any ID.
- Mentions that name where they are, such as the memo a topic is mentioned in, besides the text of the span.
- Filters of the candidates of a span and of the lists by kind, replacing the default kinds left out.
- Relations composed of others, such as 叔母 as a sister of a parent, and the transitive closure of a relation, such as 祖先.
- Qualifiers on aliases (language, abbreviation, full name) and on relations, such as a period of validity, with a link as a link end.
- Saving a relation map's choices as a view of its own.
- The draft layer of the client: ephemeral sync of text being typed to other viewers. The web prototype commits a draft on idle, on blur and when the caret is moved; the final commit rules are open.
- Web UI beyond the prototype: tags, and moving text.
- Documents: embedding an existing section elsewhere, moving blocks, and setting the kind of a line from the UI; editing across blocks, as recorded in the requirements' open questions.
- Read models: backlinks, the tag hierarchy, search.
- A text link end's text chunk: keep it as where the mention was made, or find the chunk from the end's piece, by an index from a piece to the chunks that place it on the server and the client, so it never goes stale once the text moves (step 4 of the plan of one-way references, on hold).
- Readable history: edit sessions and diffs.

## UX

- Switching between a view mode and an edit mode.
- Undo and redo through the model in the editable view, whose browser undo is off.

## Infra

- A persistent event store behind the `EventStore` contract, and snapshots. A server over a store that already holds events builds the access index from them before it accepts commands. A store that awaits before it appends checks the authorization version inside its append, as the in-memory store's single turn does now.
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
