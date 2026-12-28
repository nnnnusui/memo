# Access per ID, with a parent

## Intent

Make authorization decide from the latest state of `Access` aggregates alone, independently of the domain's events,
so that a command or a delivery is decided by loading a few streams instead of an index of every ID held in one
process. This is the first step toward a server whose command, query and notification sides scale apart
([scalable server](202612241032_done_scalable_server.md)).

```text
Domain       textChunk.created(document: D)          referent.promoted(parent: W)
                     │ appended                             │ appended
Application  effect: access:C attached(parent: D)    effect: access:R reparented(parent: W)
                     │
Authorization decide(target) = access:C → access:D → access:R → access:W, loaded at their latest revisions
```

## Decisions

- **Every ID has an `Access` aggregate,** the stream `access:<id>`, which the existing aggregate becomes rather than a
  new one: its grants by user and by group, and the ID of its parent, whose roles it inherits.
- **Access events are issued by the application,** as an effect of a domain event the bus has appended, such as a
  text chunk's `created`; the domain issues none and knows nothing of access.
- **The bus answers a command once its access effects are appended,** so the sender's next command finds the access of
  what it created. Others may meet the gap between the two appends, where the new ID has no access and is refused.
- **Access is read at its latest, and the gap between a decision and the append is allowed:** the bus no longer
  compares an authorization version before appending, so a grant revoked meanwhile may let one command through.
- **What an aggregate's own state decides is left to the aggregate:** a policy rule may answer `allowed` with the
  authority `domainDefault` instead of `granted`. The bus writes the authority into the command's metadata, as it
  writes the actor, and the aggregate refuses a `domainDefault` command its own rule does not allow, such as an edit of
  a comment by an actor who did not create it. Access passing a command and its aggregate refusing it is a valid
  outcome. The domain still decides nothing by roles: it reads only whether its own rule applies.
- **How a revoke on a scope reaches the deliveries of what is under it is left out for now:** the hub keeps checking
  each delivery, with no index from a scope to what is under it.
- **Facts of a stream are kept by the event sourcing core,** apart from the domain's state: who created it and when,
  who changed it last and when, and its revision, taken from the metadata of its first and last events the same way
  for every stream. `load` gives `{ state, facts }`, and `check` is given the facts, which a rule reads only where it
  needs them. `handle` and replicas are not, as the rules that read facts are those of `domainDefault`, which only the
  server decides. `updated` is the last event, the system's included; an aggregate that needs another
  meaning, such as the last edit by a user, keeps it in its own state from its events. `Aggregate.define`, an unused
  wrapper that counts a revision from 0, is replaced by the facts.

The attributes the policy reads from the access index now are covered this way:

| Now read from the access index | Used for | Covered by |
| --- | --- | --- |
| `parent` | inheriting roles; whether a comment is under the workspace it is promoted to | `Access.parent`, set by `attached` and `reparented` |
| `creator` of a workspace | its creator opening its access | the effect of `workspace.created`, which opens the access with the creator as owner |
| `creator` of a comment | its creator, as a commenter, acting as an editor on it and its details | `domainDefault` for a commenter, and the comment's rule over `facts.created.actor`; an editor is `granted` |
| `creator` of a link | its creator changing it as a commenter | `domainDefault`, and the link's rule over its facts |
| `target` of a link, and the target's `creator` | a link to one's own comment needing commenter only | `domainDefault`, and the link's `check`, which loads the comment with its facts |
| `referentKind` | the role writing in details needs: editor for a memo, the document's role for a section, annotator otherwise; and the comments that delegate | `Access.attributes.referentKind`, set by the effect from the kind, and changed when a comment is promoted |

## Steps

1. `@/shared/core/es`: the facts of a stream, built from the metadata of its events; the bus's `load` gives them
   beside the state, and passes them to `check`, with a loader of other aggregates' states and facts;
   `Aggregate.define` goes.
2. `@/shared/core/authz`: the `Access` aggregate per ID: `attached` and `reparented` with the parent and the
   attributes, and grants only once `opened`, which keeps an owner from then on. The authorizer reads a loader of access states and follows
   parents, fail-closed when one is missing; a decision carries its authority, `granted` or `domainDefault`.
3. `@/shared/core/app/server`: the bus writes the authority into the command's metadata, and runs the access effects
   of the events it appends, as the system actor with the idempotency key `<event ID>/access`, before it answers; no
   authorization version and no `contended`.
4. `@/core/authz`: the effects of this project, from the relations of `AccessIndex`; the policy over loaded access
   states, with `domainDefault` for the rules of creators.
5. `@/core/domain`: comments and links refuse a `domainDefault` command from an actor other than their creator, by
   their facts; the check of a link to one's own comment; and the checks of the document and the text chunks of a
   comment's details, which load the comment they belong to and refuse a `domainDefault` command from another actor.
6. `@/core/app/server`: subscriptions decide by loaded access states; `AccessControl` and the access index go, or stay
   for the client only.
7. `@/web`: `Grants` reads the roles of opened accesses only, and keeps reading inheritance through the streams from
   a text chunk up to its workspace, which name the same tree; the seed no longer opens the workspace; the e2e tests.
8. Tests, `docs/ARCHITECTURE.md`, the glossary and `docs/TODO.md`.
