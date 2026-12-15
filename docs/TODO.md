# TODO

The in-memory domain model is in place. Next comes making it durable and reachable, then the learning notes UI.

## Next

- Validate command payloads at run time at the bus boundary; the bus erases the domain's command types.
- A persistent event store behind the `EventStore` contract, and snapshots. A server over a store that already holds events builds the access index from them before it accepts commands.
- Store process manager state durably, or rebuild it from the events of each correlation.
- A server that serves commands and event subscriptions over WebSocket, on Node.js first, then on Cloudflare Workers with a Durable Object per aggregate.
- The draft layer of the client: ephemeral sync of text being typed to other viewers. The web prototype commits a draft on idle, on blur and when the caret is moved; the final commit rules are open.
- Connect the web prototype to the network server in place of `LocalServer`, and load only the sections in view.
- Read models for annotating, in place of the scans of `Referents` in the web prototype: referents by label and alias for picking candidates, links by piece for rendering a section's annotations, and the details of a referent.
- Undo and redo through the model in the editable view, whose browser undo is off.
- Web UI beyond the prototype: documents with several sections, tags, and moving text.

## Later

- Read models: backlinks, the tag hierarchy, search.
- Readable history: edit sessions and diffs.
- Read permissions: hide from `follow` and from rendering what a client may not read.
- Authentication: actors from authenticated connections, in place of the names of the prototype's clients.
- Adapt the editor to the role, such as no editing for a commenter, in place of rolling rejected commands back.
- Index placement for long sections; lookups are linear scans now.
