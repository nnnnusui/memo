# Cache, then fresh

Show what the client holds of a stream or a query's answer at once when a view opens again, say that it is being refreshed, and show the server's state once it arrives. Today a watched query's answer is dropped when the watch stops, so a tooltip opened again after the grace period loads anew.

## Decisions

- **Caught up:** the hub's first delivery after a subscribe is always sent, with no events when the client has them all, so the client knows when its state of a stream is the server's.
- **Origins:** `fresh` is a stream the client has caught up with since it subscribed; `cache` is one it holds without that, unsubscribed or subscribed and not yet caught up.
- **Answers:** a query's last answer is kept after the watch stops. Watched again, it answers at once as `cache`, and is `fresh` once the server answers the new watch.
- **Indicator:** a tooltip whose details read anything from the cache shows its content with an indicator that it is being refreshed, until all of them are fresh.

## Steps

1. The hub's first delivery after a subscribe; spec.
2. `ClientSession`: caught-up streams, kept answers and their origin; specs.
3. `useDetails` tells whether it reads from the cache, and the tooltip shows the indicator; e2e.
4. Docs.
