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

- Bring back what an effect that was refused leaves undone, such as an ID without an assignment.
- Index placement for long text chunks; lookups are linear scans now.

## Server

- A deployment of `@/worker` with the web, by the [scalable server](plan/202612241032_scalable_server.md); it waits for authentication, without which a production build answers no request.
- Fewer round trips for chained reads, such as a relation map or the role on a text, which wait for one subscription after another.
- Finding the loss of the last push of a stream without waiting for its next event.
- A server-side projection of the relation graph, so a map reads its edges in one answer instead of the links of every relation and the streams up to each subject.
- A read model of referents by label and alias for picking candidates, in place of reading every referent of the workspace while the annotate panel is open.
- Authentication: actors from authenticated connections, in place of the names of the prototype's clients, by the [plan](plan/202612280048_authentication.md).
