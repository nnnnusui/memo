# Layered client store

Put one layer between the server's answers and the views of a client: for each stream, the state the server sent, the client's pending commands, and its rejected commands, read through as one state, with where each part of it comes from. Views read the state as one, and only what shows a status asks where a part comes from.

## Decisions

- **Layers:** a replica holds the confirmed state, the pending commands, and the rejected commands. Its layers are the confirmed state, then the state after each pending command, then after each rejected one, each predicted as now. A rejected command that no longer applies changes nothing.
- **Two reads of a stream:** `view` is the state commands build on, confirmed and pending, as now. `read` gives the state of every layer, rejected ones included, with its origin, for what is only shown; a command is never predicted on a rejected one.
- **Origins:** `fresh` for the state of a stream the client is subscribed to, `cache` for one it holds without being subscribed, and `pending` or `rejected` with the ID of the command that brought it. The origin of a part of a state, such as a character of a section, is found by comparing the layers: the layer it first shows in brought it, and the layer it stops showing in removed it.
- **Answers of queries:** the server's answer, with the IDs that only the client's own layers bring: a stream that the client holds with no confirmed state, whose state in every layer answers the query, such as a pending or rejected link from text that a held section places. Views read the answer as one list, and the origin of each ID from its stream.
- **Replacing the status modules:** the status of edits and of annotations is read from the layers. `EditStatus` compares the layers of a section's placement; `AnnotationStatus` gives way to the origin of each link. A rejected annotation's referent and details are read from the rejected layers, so its tooltip shows its label and its text.
- **Where:** the layers and the comparison are generic, in `@/shared/core/app/client`; which IDs a held state answers a query with is this project's, in `@/core/app/client`.

## Steps

1. `@/shared/core/app/client`: rejected commands in the replica, its layers, and the origins of a state's parts; specs.
2. `ClientSession`: `read` and the origins of streams, rejections held in the replicas; specs.
3. Answers with the client's own IDs (`@/core/app/client/LocalAnswers`); specs.
4. `EditStatus` from the layers, marks from the origin of links, and the rejected annotation's content in its tooltip; e2e.
5. Docs: ARCHITECTURE.md and Glossary.md.
