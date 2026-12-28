# Authentication

## Intent

Sign users in with OpenID Connect, Google first, so that `@/worker` knows who sends a request and a production build can
answer. A user works from several devices at once, each signed in on its own, finds the same workspaces on all of them,
and can sign out a device that is not at hand.

```text
browser ─GET /login/google─▶ worker: state, nonce and PKCE verifier in a short-lived cookie ─▶ Google
browser ◀────code── Google
browser ─GET /login/callback─▶ worker: exchanges the code, checks the ID token ─▶ User DO: a new session
        ◀─ the session, in an HttpOnly cookie
browser ─each request, with the cookie─▶ worker ─▶ User DO: is the session there still?
```

## Findings

- **A cookie the page cannot read is enough here.** The web and the worker share one origin, for which
  [RFC 10017](https://www.rfc-editor.org/rfc/rfc10017.html) (7.1) names a plain cookie session as a fit. No access token
  is used: the ID token is read once, by the worker, straight from the provider.
- **DPoP has nothing to bind.** It binds access and refresh tokens to a key, and the page holds neither.
- **Another device could not find a workspace:** a page knows only the one it keeps in `localStorage`, and nothing
  answers which workspaces a user has a role on.

## Decisions

- **The session cookie** is `HttpOnly` and `SameSite=Lax`, and `Secure` with the `__Host-` prefix over HTTPS. It names the
  user and the session and holds a random secret, of which the server keeps only a hash.
- **A User DO per user** keeps the name as of the last login and the sessions: the browser, when each began, and the day
  it was last used. Every request asks it, so ending a session takes effect at once. A session ends 30 days after its
  last use.
- **Ending a session closes its sockets:** the Realtime DO tells the User DO of the socket it opened and of its end.
- **Other sites cannot use the cookie:** a `POST` or a WebSocket whose `Origin` is not the worker's own is refused.
- **A page is told when its user changed.** It names the user it shows in `Expected-User`, and the worker answers 401 when
  the cookie is another's, such as after signing in as someone else in another tab.
- **A login is kept in the browser that began it,** in a cookie for ten minutes, so that nobody is signed in by a link of
  another. The server keeps nothing of it.
- **A user's ID is a hash of the issuer and the subject,** in the form of a UUID, so it needs no registry and tells
  neither. The email address is neither asked for nor kept.
- **The workspaces of a user are a discovery query,** `workspacesOf`, answered by the Projection DO of the user's ID,
  which the `Access` of a workspace tells of each grant. Only the user may read it. The notebook opens the workspace
  used last on the device, else the first of the answer, and makes one when there is none.
- **In development a user can also sign in by name,** with the same session and without a provider. The prototype, whose
  panes are several users in one browser, is for development only and keeps the `Development-User` and `Guest-Token`
  headers. A production build has none of these.
- **`oauth4webapi`** speaks to the provider, by discovery; it has no dependencies.

## Out of Scope

- GitHub, which comes next, and several providers for one user.
- Finding a person to grant a role to. The account menu shows the user's own ID to pass on; invitation links come later.
- Listing what was shared with a user apart from a workspace, such as one memo, which has an `Access` of its own.
- Guests in production.
- The deployment, with the web served from the origin of the worker.

## Needed From the Owner

- An OAuth client of Google, with the redirect URI `<origin>/api/login/callback`. Its secret goes to the secrets of the
  worker, and to an ignored file for development, never into the repository. Only the last step needs it.

## Steps

- [x] Sessions: the User DO, the cookie, signing in by name in development, listing sessions and ending them.
- [x] Google: the redirect, the callback, and the checks of the ID token.
- [x] `workspacesOf`.
- [x] Web: signing in and out in the notebook, the account menu with the user's ID and sessions, what shows when a
  session ends, and choosing a workspace.
- [x] The architecture, the Glossary, the Readme and the TODO.
- [x] A login with Google itself.

## Test Cases

- A request without a session, or with a changed secret, is refused.
- A `POST` from another origin is refused, and one that expects another user.
- A callback is refused with another `state`, or in a browser that did not begin the login.
- An ID token of another issuer or audience, with another nonce, or expired is refused.
- Signing out refuses the next request and closes the socket.
- A user signed in on two devices finds the same workspace on both, and an edit on one shows on the other.
- Signing out one device from another ends that session alone.
- A workspace shared with a user joins their list, and leaves it when the role is revoked; no one else may read the list.
- A production build ignores `Development-User` and offers no login by name.
