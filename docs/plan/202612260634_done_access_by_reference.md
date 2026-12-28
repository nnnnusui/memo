# Access by reference

## Intent

Decide whether an ID may be read or changed from that ID alone, whatever workspace, document or referent it sits
under: each ID names the `Access` it is decided by, a set of grants that many IDs share, and nothing is inherited down
a tree. This replaces the access per ID with a parent ([Access per ID](202612241031_done_access_per_id_with_parent.md)),
whose decisions follow the chain of ancestors, which a server of a Durable Object per ID could follow only by many
calls or by pushing every change down the tree ([scalable server](202612241032_done_scalable_server.md)).

```text
assignment:<id>     { access: A, follows: P, workspace: W, writes, referentKind }   one per ID, beside its aggregate
access:<A>          { workspace: W, grants: user | group → role }                   shared by the IDs that name it

decide(actor, target) = role of actor on access:<assignment(target).access>, by the rules over the attributes of
                        assignment(target), and of the few IDs a command names, such as a link's source
```

## Decided

- **An `Access` is an aggregate of its own, shared by reference:** the stream `access:<accessId>`, with an ID of its
  own, holds the grants by principal and the workspace it belongs to, and always keeps an owner. It is what the user
  calls a permission tag: looking it up tells who may do what.
- **Every ID has an assignment, beside its aggregate:** the stream `assignment:<id>` names the `Access` that decides
  the ID, the ID it `follows`, its workspace, and the attributes the rules read, so no rule reads a parent:
  - `writes`: the role that writing in it needs: editor in a memo's details, annotator in other details, and for a
    section, that of the document it belongs to; text chunks and documents carry the one of their referent's details.
  - `referentKind` of a referent, and whether the ID is a comment's or a part of one, for the comment's rule.
  The assignment is thin and has no rule of its own beyond its commands, so it is not a Durable Object of its own: it
  sits in the DO of its ID, where the creation and its assignment are written in one transaction and every decision
  reads it with no call.
- **An ID is assigned when it is created, by copying the one it follows:** a text chunk follows its document, a
  document the referent it is the details of, a referent its parent (a workspace, or the document a comment annotates
  or a section belongs to), and a link the ID of its source end. The copy takes the `Access`, the workspace and
  `writes`; the ID keeps referring to the same `Access` afterwards, so a change to its grants reaches every ID that
  names it at once. A promoted comment follows the workspace, and a link given another source follows that source,
  each keeping its `Access`, as naming another needs the owners of both; so promoting needs annotator on the comment
  as well as on the workspace.
- **A workspace is created with an `Access` of its own,** whose ID derives from the workspace's, owned by the user
  who created it. The workspace is a container: its referents follow it, so they share that `Access` until one is
  given another, and adding a member is one grant.
- **Assigning another `Access` needs owner on both,** the one the ID has and the one it is given, which must be of the
  ID's workspace. Its followers that
  still name the old one are reassigned with it, as effects, one step at a time; a follower given another `Access`
  of its own stops there. Revoking a reader is a change of grants, which takes effect at once; only a reassignment
  takes effect step by step.
- **Principals are a user, `everyone` and `signedIn` for now;** a group of users, named by its UUID, is planned and
  resolved when it is decided how a group's members are known.
- **The roles and the rules stay as they are,** each read from the assignment: the role ladder, the role each command
  needs, `domainDefault` for what the aggregate decides by its state, such as the creator of a comment. A comment's
  delegation becomes a rule over the assignment's attributes: a commenter on its `Access` is passed on as
  `domainDefault` for the comment and its parts. The scope tree, `Scopes` and its delegation go.
- **Reading needs viewer on the ID's `Access`;** the `Access` itself is read by its viewers, and changed by its
  owners.

## Steps

1. `@/shared/core/authz`:
   - Make `createAccess` the shared grant set: `created { workspace, owner }`, `granted`, `revoked`, `groupGranted`,
     `groupRevoked`, keeping the last owner. Drop `attach`, `reparent`, `open`, the kind and the parent.
   - Add `createAssignment<A>`: `assigned { access, follows, workspace, attributes }`, `reassigned { access, from }`,
     `followed { follows, attributes }`. `from`, the access replaced, tells which followers go with it, and an ID the
     system assigned is compared with the one it follows again, so changes that overtake each other converge.
   - Give the authorizer a loader of an ID's assignment and of an `Access`; the rule context gets `assignment(id)`,
     `roleOf(id)` and `needs(role, id)`, each one assignment and one `Access` deep.
   - Remove `Scopes`, and reshape the specs and the sample.
2. `@/core/authz`:
   - Replace `AccessChanges` with the assignments that domain events lead to: assign on creation, by copying the
     followed ID's assignment at the time of the effect; follow on promote and on a link's new source; on
     `workspace.created`, create its `Access` and assign the workspace.
   - The reassignment of followers, by an index of each ID's followers kept by the application.
   - Rewrite the policy's `writeRole`, `detailsRole` and `isUnder` over the attributes, and the comment's rule in
     place of the delegation; `assignment` commands are the system's but `assign`; `access` commands need owner, and
     `create` a signed-in user who owns the workspace's `Access`.
3. `@/core/app`: `createAccessControl` loads `assignment:<id>` and `access:<accessId>` from the store; the effects and
   `canRead` follow. The bus still answers once the effects are appended, so the sender's next command finds the
   assignment of what it created.
4. `@/web`: the access panel shows the `Access` of the workspace and of the document of the text chunk; an owner edits
   its grants, and gives a document's referent an `Access` of its own, which starts with the grants of the one it had.
   `Grants` reads the `Access` the assignment names.
5. Docs:
   - In requirements, a section takes its document's `Access` and writing role instead of inheriting its roles, and an
     `Access` is the grants that IDs refer to.
   - Rewrite the glossary's Access Control and the architecture's access control without the scope tree.
   - Remove the TODO about sharing one memo, which an `Access` of its own settles, and the coarse revoke delivery,
     which changes of grants make exact.
6. `pnpm lint`, `pnpm test`, `pnpm test:e2e`.

## Open

| Area | Decision |
| --- | --- |
| Groups | How a group's members are known when deciding: a claim of the session, or a Group DO asked by the `Access` |
| Choosing at creation | Whether a create command may name an `Access` other than the followed one, such as a private memo |
| Listing | How the workspaces of a user are found: an index of the `Access` grants to each user, with their workspaces |
