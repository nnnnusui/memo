# Access Control

Check every command against the actor's role before the command bus handles it. The server sets who sent a command and records it in the metadata of the command's events. A policy reads the actor's roles from a read model built from those events. Grants live in an access aggregate per scope, and the scope tree says which scope each ID belongs to. This plan covers commands only. Reading stays open to every client until a later plan.

```text
client ──command──▶ server: stamp actor ─▶ policy(actor, target, command, index) ─▶ bus: idempotency ─▶ handle ─▶ append
                                               ▲                                                                    │
                                               └──────────── access index (scope tree, grants, creators) ◀─ events ─┘
```

## Steps

- [x] Actor in metadata: the bus takes the actor with each command, overwrites `actor` in the command's metadata and writes it into the metadata of its events. The process runner sends its commands as the system actor.
- [x] Policy hook in the bus: an `authorize` function, run before the idempotency check, that can answer `forbidden`. The bus works as now when it is not given.
- [x] Domain:
  - A `Workspace` aggregate, with an ID and a name.
  - An `Access` aggregate per scope, `access:{scopeId}`, with `open`, `grant` and `revoke`. An owner always remains.
  - `Document.create` names its parent: a workspace, or for details the referent they describe.
  - `Referent.create` names its parent: a workspace, or for a comment the document of the span it annotates.
  - A text link end names the section in which its span was selected.
  - `Annotate` and the seed send these fields.
- [x] Access index (`readModel/AccessIndex`), built from events: the scope tree, the grants, the creator of each ID, the kind of each referent, and the recorded scope of each link. It answers `roleOf(actor, id)`.
- [x] Policy (`access/Policy`): the role each command needs on its target, and the commenter's rules, with table-driven specs. To check a text end, it reads the state of the section that the end names.
- [x] Server wiring: `LocalServer` builds the index from the store and passes the policy to the bus. A flow spec checks that a commenter's comment is accepted and that the same commenter's text edit is rejected.
- [x] Web prototype:
  - Each client is an actor named after it.
  - The seed creates a workspace owned by A, with B as editor.
  - Each `ClientPane` shows its actor's role, and A's pane has a switch for B's role, sent as A's grant.
  - In the e2e tests, B as a commenter can add a comment, and B's text edit is rolled back and listed as a rejection.
- [x] Documents: the architecture document, the requirements (the permissions question), TODO (read permissions stay there), and the glossary's access control terms with their code.

## Decisions Made in This Plan

- **Authorization comes before the idempotency check.** A retried command from an actor who is not allowed gets `forbidden`, not the events of an earlier attempt.
- **The actor comes from the connection, never from the client's metadata.** The bus overwrites the actor in the metadata. `handle` and `apply` do not read it, so predicting on the client stays as it is. The system actor is a separate kind of actor, so no connection can claim it by a name.
- **Roles are read from an eventually consistent index.** A grant takes effect once its event is indexed. Rules that must hold at once, such as an owner always remaining, are checked in the `Access` aggregate.
- **The creator of an ID is the actor of its first event.** The index records it.
- **Roles by command:**

  | Command | Needs |
  | --- | --- |
  | `workspace.create` | any actor |
  | `access.open` with the actor as owner | the creator of the workspace, or an owner of the scope |
  | `access.grant`, `access.revoke` | owner on the scope |
  | `document.create`, `section.create`, text commands, document commands | editor on the parent; annotator for the details of a referent |
  | `referent.create` of any kind but `comment`, referent commands, link commands | annotator |
  | `referent.create` of kind `comment` | commenter on the parent |
  | `beginMoveOut` | editor on both the source and the target section |
  | commands of the process runner (system actor) | none: their cause was checked |

- **A comment is its creator's to change.** An actor who created a comment and holds at least commenter on it acts as an editor on the comment and on its details. They can also change and delete the links they created to the comment. Others need annotator, as for any referent and its details.
- **Grants live in one `Access` aggregate per scope,** for workspaces and documents alike, so any ID can become a scope later.
- **The details of a referent belong to it:** the parent of a details document is the referent it describes. A commenter can therefore write their own comment's details, but cannot create other documents.
- **A comment belongs to the document it annotates,** so a commenter granted on one document, not on its workspace, can comment there.
- **Pieces take no part in authorization.** A piece is the unit of an edit and of its history. Scopes start at sections.
- **Scope of a text span:** the text end of a link names the section where the span was selected.
  - The policy checks that the actor has the role in that section's document, and that the section shows the span's start and end as visible now.
  - The section is a record made when the link is created, or when `resource` changes its source. A later move of the text does not update it, and rendering does not read it.
  - The index records the link's scope from it. Later commands on the link are checked against the recorded scope, so a link whose text was removed can still be deleted.
- **A link belongs to the scope of its source:** a section for a text end, the referent or document otherwise.
- **A payload that lacks the fields the policy reads is forbidden.** Payloads are not validated at run time yet.

## Out of Scope

- Hiding events from clients that may not read them: `follow` still sends every event. During a cross-section move, an annotation also shows over the same text in the target section.
- Authentication: actors are named by the connection that the page opens.
- Adapting the editor to the role. Rejected commands are rolled back as they are now.
