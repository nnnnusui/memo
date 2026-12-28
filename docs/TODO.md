# TODO

Remaining work, grouped by area: features, UX, infrastructure, and the server.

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
- Readable history: edit sessions and diffs.

## UX

- Switching between a view mode and an edit mode.
- Undo and redo through the model in the editable view, whose browser undo is off.

## Infra

- Bring back what an effect that was refused leaves undone, such as an ID without an assignment.
- Index placement for long text chunks; lookups are linear scans now.

## Server

- Asking the reader to reload when reading a topic again keeps failing; the client tries again without telling.
- A deployment of `@/worker` with the web, by the [scalable server](plan/202612241032_scalable_server.md).
- Fewer round trips for chained reads, such as a relation map or the role on a text, which wait for one subscription after another.
- Finding the loss of the last push of a stream without waiting for its next event.
- A server-side projection of the relation graph, so a map reads its edges in one answer instead of the links of every relation and the streams up to each subject.
- A read model of referents by label and alias for picking candidates, in place of reading every referent of the workspace while the annotate panel is open.
- Several providers for one user, who is another user with each now.
- Finding a person to grant a role to, such as by an invitation link, and showing the names of users in place of their IDs.
- Guests in production, once a page opens a shared workspace without signing in.
- Listing what was shared with a user apart from a workspace, such as one memo, and a workspace assigned another access than its own.
