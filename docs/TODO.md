# TODO

The in-memory domain model is in place. Next comes making it durable and reachable, then the learning notes UI.

## Next

- Validate command payloads at run time at the bus boundary; the bus erases the domain's command types.
- A persistent event store behind the `EventStore` contract, and snapshots.
- Store process manager state durably, or rebuild it from the events of each correlation.
- A server that serves commands and event subscriptions over WebSocket, on Node.js first, then on Cloudflare Workers with a Durable Object per aggregate.
- The draft layer of the client: ephemeral sync of text being typed, and the commit rules.

## Later

- Read models: backlinks, the tag hierarchy, search.
- Readable history: edit sessions and diffs.
- Permissions on commands and on rendering links.
- Index placement for long sections; lookups are linear scans now.
