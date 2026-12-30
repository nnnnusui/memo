# TODO

Remaining work: what comes next, in its order, then the rest grouped by area: features, UX, infrastructure, and the server.

## Next

Each has a plan and a pull request of its own.

1. A package `packages/_storybook` that shows the parts of the web side by side, with the ways a text shows a removal (pending, rejected, and of a diff) and the looks of the popovers first.
2. The design of these, compared there: whether what restores from a diff looks as the toolbar on a selection does or as the one that sends a rejected edit again, and how a removal of a diff differs from one not synced yet.
3. Reaching the popovers from the keyboard: the toolbars of a block and of a section, such as for adding a text before it, and what restores from a diff. Decide the key that moves the focus into the nearest open one, such as Alt or Alt+F10, and that Escape brings it back.
4. The present and a past body side by side, switched to in the history column, with the same blocks and lines level with each other as they are scrolled.

## Feature

- Deleting an annotation.
- Choosing an `Access` other than the followed one as an ID is created, such as for a private memo.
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
- Readable history: a diff between any two entries, marks on what a diff tells to have moved, and named versions.
- Crediting the text that a cross-chunk move places to who moved it, before the UI for moving text.

## UX

- Switching between a view mode and an edit mode.
- Undo and redo through the model in the editable view, whose browser undo is off.

## Infra

- Bring back what an effect that was refused leaves undone, such as an ID without an assignment.
- Index placement for long text chunks; lookups are linear scans now.

## Server

- Telling that commands cannot be sent, which show as pending while the client tries again.
- Fewer round trips for chained reads, such as a relation map or the role on a text, which wait for one subscription after another.
- Finding the loss of the last push of a stream without waiting for its next event.
- A server-side projection of the relation graph, so a map reads its edges in one answer instead of the links of every relation and the streams up to each subject.
- A read model of referents by label and alias for picking candidates, in place of reading every referent of the workspace while the annotate panel is open.
- Several providers for one user, who is another user with each now.
- Finding a person to grant a role to, such as by an invitation link, and showing the names of users in place of their IDs.
- Guests in production, once a page opens a shared workspace without signing in.
- Listing what was shared with a user apart from a workspace, such as one memo, and a workspace assigned another access than its own.

### Deployment

Put off for now. The configuration it leads to is in [Architecture](ARCHITECTURE.md#deployment).

- Serving the built web as static files from the origin of `@/worker`.
- Taking requests under `/api` in the worker, which the page and the redirect URI of a login use; the proxy of Vite removes the prefix in development.
- The client IDs and secrets of Google and GitHub as secrets of the worker, with `<origin>/api/login/callback` registered at both.

### Once Use Calls for It

- A cache of a workspace's `Access` in the Aggregate DOs, invalidated as the Fanout DOs are, when every command of the workspace reading it is too much for its DO.
- Read models that cross the tree, such as full-text search, in D1, built by walking down from the workspaces.
- Snapshots at older revisions, when folding a long stream from its start holds up a past body.
- The changes of links kept with the text chunk that they are on, when asking each link holds up the history of a text with many annotations.
- A Realtime DO per workspace in place of one per connection, when a popular Fanout DO pushes to too many.
- Moving old events from a DO to R2, by its alarm.
