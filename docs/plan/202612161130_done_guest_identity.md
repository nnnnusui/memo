# Guest identity

Give every anonymous actor a guest ID that the server issues, so a guest owns what they create, such as a comment, and may comment when `everyone` holds commenter. The client keeps the guest's token in `localStorage`, so a browser stays the same guest while the server knows the token.

## Decisions

- An anonymous actor is `{ kind: "anonymous"; id }`. The ID is public: it is recorded as the creator of what the guest creates. Groups do not change: a guest holds only what `everyone` is granted, and still needs to sign in to create a workspace or open a scope's access.
- The server issues a guest a secret token and an ID, separate from each other, so reading the ID in an event does not let anyone act as the guest. The client never chooses the ID: it presents the token, and the server answers with the guest it names, or issues a new one for an unknown or missing token.
- Creators are compared by `Actor.same`, which matches kind and ID, so a guest never matches a user with the same name, and the system matches no one. The creator of a comment is raised to editor on it whether a user or a guest.
- The token is kept in `localStorage`, not in a cookie: in the page server no request carries cookies, and a guest's token guards only what a guest may do. When a network server comes, the signed-in session goes in an `HttpOnly` cookie; the guest token may follow it.
- In the prototype each pane stands for its own browser, so each pane keeps its token under its own key. The page server keeps its tokens in memory, as it keeps its events, so a reload starts new guests.

## Steps

1. Engine and rules: `Actor.anonymous(id)`, `Actor.same`, creator checks by `Actor.same` in the access index and the policy; specs, including a guest adding a comment under `everyone` commenter.
2. Guest sign-in: a guest registry on the server (`@/shared/core/app/server/Guests`), `LocalServer.signInAsGuest(token)`, the client's token store over `localStorage`, a pane per key in the prototype, and the guest ID shown in the pane; an e2e test of a guest's comment.
3. Docs: ARCHITECTURE.md and Glossary.md.
