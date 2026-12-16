# Group Grants

Let roles be granted to two groups besides named users: `everyone`, which includes signed-out readers, and `signedIn`, every signed-in user. A user's role on a scope is the strongest of their own grant, the `signedIn` grant and the `everyone` grant, on the scope or above it. The prototype gets sign-out and sign-in on each pane, and a button that adds a pane, so that each kind of reader can be tried.

## Decisions

- **Actor:** `Actor.anonymous` is a third kind, `{ kind: "anonymous" }`, for a connection that is not signed in. It holds only what `everyone` is granted, creates nothing that needs an owner, and is never a creator to whom the comment rule applies.
- **Access aggregate (engine):**
  - The state gains `groups: { everyone?: R; signedIn?: R }` beside `grants`, so that no user name can collide with a group.
  - The commands `grantGroup { group, role }` and `revokeGroup { group }` give the events `groupGranted` and `groupRevoked`.
  - A group never holds the owner role. Every other role is allowed, and the rejection is `groupOwner`; there are no finer limits.
- **Scope index (engine):**
  - It keeps the groups of each scope with its grants.
  - `roleOf` takes an actor in place of a user name: a user's grant, `signedIn` and `everyone` for a user; only `everyone` for an anonymous actor.
  - `elevate` gets the actor. `canRead` is unchanged in use.
- **Authorizer (engine):** a rule gets the `actor`, and `user` only when it is a signed-in user's ID.
- **Rules (project):**
  - `workspace.create` and `access.open` need a signed-in user.
  - `grantGroup` and `revokeGroup` need owner, as `grant` does.
  - The rest stand as they are, with the actor's role from the index.
- **Client:**
  - `ClientSession` connects as an actor; `name` is `undefined` when signed out.
  - `Grants.roleOf` takes the same three sources.
  - `AccessPanel` lists the two groups above the users, each with a select that includes "—" for no grant, and owner left out.
- **Prototype:**
  - Each pane has "ログアウト", which reconnects it as anonymous, and, when signed out, a name field with "ログイン". Either one disconnects the session and starts a new one, since what the pane may read changes.
  - "クライアントを追加" adds a signed-out pane.
  - A pane's heading is `Client {name}`, or `Client (anonymous)` when signed out.

## Steps

- [x] Engine and rules: `Actor.anonymous`; groups in `Access` and in the scope index; `roleOf` and the rule context by actor; the project's rules; specs.
- [x] Client: groups in `Grants` and `AccessPanel`; `ClientSession` by actor. Lint and tests pass.
- [x] Prototype: sign-out and sign-in, the button that adds a pane; e2e tests for `everyone` and `signedIn`, and for a group that cannot be owner.
- [x] Documents: the architecture document and the glossary.
