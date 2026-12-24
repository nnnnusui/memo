# Access per ID, with a parent

## Intent

Make authorization decide from the latest state of `Access` aggregates alone, independently of the domain's events,
so that a command or a delivery is decided by loading a few streams instead of an index of every ID held in one
process. This is the first step toward a server whose command, query and notification sides scale apart
([scalable server](202612241032_scalable_server.md)).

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
- **What an aggregate's own state decides is left to the aggregate:** a decision may pass a command on to the domain's
  rule, which the aggregate applies and may refuse. Access passing a command and its aggregate refusing it is a valid
  outcome.
- **How a revoke on a scope reaches the deliveries of what is under it is left out for now:** the hub keeps checking
  each delivery, with no index from a scope to what is under it.

## To Confirm

How the attributes the policy reads now are covered once it reads `Access` only. The proposal:

| Now read from the access index | Used for | Proposed |
| --- | --- | --- |
| `parent` | inheriting roles; whether a comment is under the workspace it is promoted to | `Access.parent`, set by `attached` and `reparented` |
| `creator` of a workspace | its creator opening its access | the effect of `workspace.created` opens the access with the creator as owner |
| `creator` of a comment | its creator, as a commenter, acting as an editor on it and its details | the domain's rule: see below |
| `creator` of a link | its creator changing it as a commenter | the domain's rule |
| `target` of a link, and the target's `creator` | a link to one's own comment needing commenter only | the domain's rule, in the link's `check`, which loads the comment |
| `referentKind` | the role writing in details needs: editor for a memo, the document's role for a section, annotator otherwise | `Access.writes`, set by the effect from the kind: a role, or `inherit` for the role of the parent |

**The domain's rule:** a policy rule may answer `allowed` with the authority `domainDefault` instead of `granted`.
The bus writes the authority into the command's metadata, as it writes the actor, and the aggregate refuses a
`domainDefault` command its own rule does not allow, such as an edit of a comment by an actor who did not create it.
A commenter on a comment's scope is passed on this way; an editor is `granted`. The comment and the link then hold
their creator in their state.

- Is this what "a policy that follows the domain's default rule" means, or does it mean `Access.writes`, a default the
  domain sets per ID, or both?
- The domain would then read an authority and hold creators, where it now holds nothing for access control. Is that
  boundary accepted, as the domain still decides nothing by roles?

## Steps

1. `@/shared/core/authz`: the `Access` aggregate per ID: `attached` and `reparented` with the parent, `writes`, and an
   owner only once `opened`, which keeps one from then on. The authorizer reads a loader of access states and follows
   parents, fail-closed when one is missing; the authority of a decision.
2. `@/shared/core/app/server`: the bus runs the access effects of the events it appends, as the system actor with the
   idempotency key `<event ID>/access`, before it answers; no authorization version and no `contended`.
3. `@/core/authz`: the effects of this project, from the relations of `AccessIndex`; the policy over loaded access
   states, with `domainDefault` for the rules of creators.
4. `@/core/domain`: comments and links hold their creator, and refuse a `domainDefault` command their rule does not
   allow; the check of a link to one's own comment.
5. `@/core/app/server`: subscriptions decide by loaded access states; `AccessControl` and the access index go, or stay
   for the client only.
6. `@/web`: `Grants` and the access panel read inheritance from `Access.parent`; the e2e tests of access.
7. Tests, `docs/ARCHITECTURE.md`, the glossary and `docs/TODO.md`.
