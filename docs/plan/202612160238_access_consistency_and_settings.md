# Access Consistency and Settings

Close the two gaps of access control that are left, and give owners a screen to set roles:

1. A command is decided on access that may change before its events are appended. The bus decides again when the index changed meanwhile.
2. A reader whose access is revoked keeps what they had read. The hub tells the client to forget a stream it may no longer read.
3. Roles are set from one select per user in the pane header. A settings panel lists, grants, changes and revokes the roles on the workspace and on the document.

## Decisions

- **Fence on the decision:**
  - The bus takes an `authorizationVersion` beside `authorize`: any value that changes whenever the index changes, the index itself for access control.
  - Just before appending, the bus compares the version with the one its decision was made on. When they differ, it decides again and handles the command again on fresh state; after 8 attempts in a row it gives up with `contended`.
  - The guarantee: a command's events are appended only if the decision was made on an index that has taken in every event stored before them. With the in-memory store, the check and the append run in one turn, so nothing comes between them. A store over a network has to make the same check inside its append; that is noted in TODO for the persistent store.
- **Forgetting on revocation:**
  - The hub sends `{ kind: "forget", stream }` when a delivery finds the actor may no longer read a stream they were given events of. It then delivers that stream from version 0 if they may read it again.
  - The client drops the stream's replica and its pending commands, and the text of pieces that only that stream brought. A forgotten stream stays subscribed while it is retained, so it comes back once access returns.
  - Watched answers are already filtered by read access.
- **Settings panel (`AccessPanel`):**
  - It opens from a "権限設定" button in the pane.
  - Its scopes are the workspace and the document of the pane's section.
  - For each scope, it lists the users with their roles there, with a select to change a role, a button to revoke it, and a row to grant a role to a user by name.
  - It shows the roles a scope inherits from above it. A role on the document can only add to the one inherited from the workspace, never take it away.
  - A document without its own access has a button to open it, for an owner. Rejections, such as removing the last owner, show in the pane header as now, with the error's kind.
  - The header shows the user's role on the section: the strongest one granted on the workspace or the document.
  - The role selects in the header are removed.

## Steps

- [x] Fence: `authorizationVersion` in the command bus, from access control; specs for access that is revoked, and access that changes but still allows, while a command is being decided.
- [ ] Forget: the `forget` message in the hub and the client session; specs for the hub and the session; an e2e test that a revoked pane loses the text and gets it back with a new grant.
- [ ] Settings: `AccessPanel` and the role on the section in `ClientPane`; e2e tests for granting, changing and revoking roles, a document's own access, and the last owner.
- [ ] Documents: the architecture document, the glossary and TODO.
