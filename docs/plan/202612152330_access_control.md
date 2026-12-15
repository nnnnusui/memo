# Access Control

Check every command against the actor's role before the command bus handles it. The server sets who sent a command and records it in the metadata of the command's events. A policy reads the actor's roles from a read model built from those events. Grants live in an access aggregate per scope, and the scope tree says which scope each ID belongs to. This plan covers commands only. Reading stays open to every client until a later plan.

```text
client ──command──▶ server: stamp actor ─▶ policy(actor, target, command, index) ─▶ bus: idempotency ─▶ handle ─▶ append
                                               ▲                                                                    │
                                               └──────────── access index (scope tree, grants, creators) ◀─ events ─┘
```

## Steps

- [ ] Actor in metadata: the bus takes the actor with each command, overwrites `actor` in the command's metadata and writes it into the metadata of its events. The process runner sends its commands as the system actor.
- [ ] Policy hook in the bus: an `authorize` function, run before the idempotency check, that can answer `forbidden`. The bus works as now when it is not given.
- [ ] Domain: a `Workspace` aggregate (an ID and a name) and an `Access` aggregate per scope (`access:{scopeId}`: `open`, `grant`, `revoke`; an owner always remains). `Document.create` names its parent: a workspace, or for details the referent they describe. `Referent.create` names its workspace, and `Annotate` and the seed send them.
- [ ] Access index (`readModel/AccessIndex`): the scope tree, the grants, the creator of each ID, and the placement of each section by the pieces it places, built from events, with `roleOf(actor, id)`.
- [ ] Policy (`access/Policy`): the role each command needs on its target, and the commenter's rules, with table-driven specs.
- [ ] Server wiring: `LocalServer` builds the index from the store and passes the policy to the bus. A flow spec covers a commenter's comment being accepted and the same commenter's text edit being rejected.
- [ ] Web prototype: each client is an actor named after it. The seed creates a workspace owned by A, with B as editor. Each `ClientPane` shows its actor's role, and A's pane has a switch for B's role, sent as A's grant. In the e2e tests, B as a commenter can add a comment, and B's text edit is rolled back and listed as a rejection.
- [ ] Documents: the architecture document, requirements (the permissions question), TODO (reading permissions stay), and the glossary's access control terms with their code.

## Decisions Made in This Plan

- **Authorization comes before the idempotency check.** A retried command from an actor who is not allowed gets `forbidden`, not the events of an earlier attempt.
- **The actor comes from the connection, never from the client's metadata.** The bus overwrites the actor in the metadata. `handle` and `apply` do not read it, so predicting on the client stays as it is.
- **Roles are read from an eventually consistent index.** A grant takes effect once its event is indexed. Rules that must hold at once, such as an owner always remaining, are checked in the `Access` aggregate.
- **The creator of an ID is the actor of its first event.** The index records it. Changing or removing one's own comment depends on it.
- **Roles by command:**

  | Command | Needs |
  | --- | --- |
  | `workspace.create`, then `access.open` on it with the actor as owner | any actor |
  | `access.grant`, `access.revoke` | owner on the scope |
  | `document.create` in a workspace, `section.create`, text commands, document commands | editor |
  | `referent.create` of any kind but `comment`, referent commands, link commands | annotator |
  | `referent.create` of kind `comment` | commenter |
  | commands on a comment, its details and its links, by their creator | commenter |
  | `beginMoveOut` | editor on both the source and the target section |
  | commands of the process runner (system actor) | none: their cause was checked |

- **Grants live in one `Access` aggregate per scope,** for workspaces and documents alike, so any ID can become a scope later.
- **The details of a referent belong to it:** a details document's parent is the referent it describes, so a commenter can write their comment's details and cannot create other documents.
- **Scope of a text span:** a span belongs to the sections that show its start and its end as visible now. The actor needs the role in each of them. A span with an end visible nowhere, such as removed text, is forbidden. A character is visible in one section, except during a cross-section move, between `rangePlaced` and `rangeMovedOut`, when it is visible in both and both are checked. The index records the scope of a link when it is created, and again when `resource` changes its source; later commands on the link are checked against the recorded scope, so a link whose text was removed can still be deleted.
- **A link belongs to the scope of its source.** A `refersTo` link from text to a comment needs commenter on the text, plus being the comment's creator.
- **A payload that lacks the fields the policy reads is forbidden.** Payloads are not validated at run time yet.

## Out of Scope

- Hiding events from clients that may not read them: `follow` still sends every event.
- Authentication: actors are named by the connection that the page opens.
- Adapting the editor to the role. Rejected commands are rolled back as they are now.
