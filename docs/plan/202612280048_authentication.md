# Authentication

## Intent

Sign users in with OpenID Connect, so that `@/worker` knows who sends a request and a production build can answer. What
a browser holds to stay signed in must be of no use elsewhere: neither to a script injected into the page nor to
someone who copied it. A user works from several devices at once, each signed in on its own, and finds the same
workspaces on all of them.

```text
browser: a key pair, its private key not extractable, in IndexedDB
  ─POST /login, proof────────▶ worker: state, PKCE verifier and the thumbprint of the key, in a Login DO ─▶ the URL of the provider
  ─▶ provider ─code─▶ GET /login/callback: exchanges the code, checks the ID token
  ◀─ the session in an HttpOnly cookie, bound to the key that began the login
  ─each request, cookie and proof▶ worker ─▶ Session DO: user, thumbprint, expiry
```

## Findings

- **DPoP ends at the server that issues the token.** Google binds its refresh tokens to a key and leaves its access
  tokens bearer tokens ([guide](https://developers.google.com/identity/protocols/oauth2/resources/dpop-adoption)). Only
  the ID token is used here, once, so what DPoP can protect is the session between the browser and `@/worker`.
- **DPoP alone does not hold against an injected script.** The script can start a login of its own under a key it
  chose, and take the tokens away ([RFC 10017](https://www.rfc-editor.org/rfc/rfc10017.html), 6.3.4.2.2). That RFC
  recommends a cookie the page cannot read for applications that handle personal data.
- **A cookie alone does not hold against a copy of it,** such as by malware or from a log, which works anywhere.
- **`ath` needs the page to read the token,** which an `HttpOnly` cookie rules out, and a browser's `WebSocket` sends no
  headers of the page's choosing.

- **Another device could not find a workspace:** a page knows only the one it keeps in `localStorage`, and nothing
  answers which workspaces a user has a role on.

## Decisions

- **A session is an `HttpOnly` cookie bound to a key, and each request also carries a DPoP proof.** The cookie takes the
  place of the access token. The proof is the JWT of [RFC 9449](https://www.rfc-editor.org/rfc/rfc9449.html), checked as
  its 4.3 says except for `ath`; the session names the thumbprint instead. This is not the `Authorization: DPoP` scheme
  of the RFC. A login begun by an injected script ends in a cookie it cannot read, and a copied cookie lacks the key.
  An injected script can still act while the page is open, as with any design.
- **The cookie is `__Host-`, `Secure`, `HttpOnly` and `SameSite=Lax`,** a random value whose hash names its Session DO.
  A request without a proof is refused, so another site cannot send one with the cookie.
- **Every request asks the Session DO,** so signing out takes effect at once. It also remembers the `jti` of recent
  proofs, in memory, and refuses a second use. A proof is taken for a minute around the server's time; a client whose
  clock is off corrects it by the `Date` of the refusal.
- **A login belongs to the key that began it:** the Login DO of its `state` is used once and expires in ten minutes. The
  callback also needs a short-lived cookie set as the login began, so that nobody is signed in by a link of another.
- **The WebSocket is opened with a ticket,** answered to a request with a proof, for one use within a minute. The
  Realtime DO closes the socket when the session ends.
- **A device has a session and a key of its own.** A key never leaves its device, so each signs in once, by the
  provider, which gives the same user. Nothing else tells the devices of a user apart: a command, its actor and what is
  delivered are the same from each.
- **A User DO lists the sessions of its user,** with the browser and when each began and was last used, to the day, so
  that a lost device can be signed out from another, or all the others at once.
- **The workspaces of a user are a discovery query,** `workspacesOf`, answered by the Projection DO of the user's ID,
  which the `Access` of a workspace tells of each grant as other references are told. Only the user may read it. The
  notebook opens the workspace used last on the device, else the first of the answer, and makes one when there is none.
- **A guest is a key:** the ID is a hash of the key's thumbprint, and the proof alone names the guest, so the guest token
  goes.
- **A user's ID is a hash of the issuer and the subject,** in the form of a UUID as every ID with DOs of its own, so it needs no registry and tells neither. The name is kept
  as of the last login, for showing it. The email address is neither asked for nor kept.
- **Google first, by discovery,** so that another OpenID provider is a matter of settings. GitHub is no OpenID provider
  for users, and would need code of its own.
- **In development a user signs in by name,** with the same session and proofs and without a provider. The prototype,
  whose panes are several users in one browser, stays development only and keeps the `Development-User` header. A
  production build has neither.
- **`jose` and `oauth4webapi`** check the tokens and speak to the provider; neither has dependencies.

## Out of Scope

- Finding a person to grant a role to. The settings show the user's own ID to pass on; invitation links come later.
- Listing what was shared with a user apart from a workspace, such as one memo, which has an `Access` of its own.
- A guest on several devices: a guest is another on each.
- Several providers for one user, and carrying what a guest wrote over to the user they sign in as.
- The deployment, with the web served from the origin of the worker.

## Needed From the Owner

- An OAuth client of Google, with the redirect URI `<origin>/api/login/callback`. Its secret goes to the secrets of the
  worker, and to an ignored file for development, never into the repository. Nothing before the last step needs it.

## Steps

- [ ] Proofs: making them in the browser with a stored key, and checking them in the worker.
- [ ] Sessions: the Session DO, the cookie, the ticket of the WebSocket, signing out, and guests by key.
- [ ] Login: the Login DO, the provider by discovery, the callback, and signing in by name in development.
- [ ] Several devices: the User DO, listing sessions and ending them, and `workspacesOf`.
- [ ] Web: signing in and out in the notebook, the user's name and ID, and what shows when a session ends, the
  sessions of the user, and choosing a workspace.
- [ ] The architecture, the Glossary, the Readme and the TODO, then a login with Google itself.

## Test Cases

- A request is refused without a proof, with one of another key, method or URL, with an old one, and with one used twice.
- A cookie copied to a browser without the key is refused.
- A callback is refused with a `state` that is unknown, used or expired, or in a browser that did not begin the login.
- An ID token of another issuer or audience, with another nonce, or expired is refused.
- Signing out refuses the next request and closes the socket.
- A user signed in on two devices finds the same workspace on both, and an edit on one shows on the other.
- Signing out one device from another ends that session alone, and closes its socket.
- A workspace shared with a user joins their list, and leaves it when the role is revoked; no one else may read the list.
- A guest comes back as the same one, and is another in another browser.
- A production build ignores `Development-User` and offers no login by name.
