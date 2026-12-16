# Architecture

The domain is pure TypeScript: each aggregate is a `handle` (command to events) and an `apply` (event to state), built with the event sourcing core in `src/core/es`. Around it, the server side stores events and runs process managers, and the client side predicts its own commands until the server confirms them. Everything runs in memory for now; the design and its open questions are in [requirements](requirements.md).

```text
client                         server
Replica ──command──▶ CommandBus ──▶ authorize ──▶ aggregate.handle ──▶ EventStore.append
   ▲                                     ▲                               │
   │                       AccessIndex ◀─┼───────────────────────────────┤
   └──── events of subscribed streams ◀── Subscriptions ◀────────────────┤
                                                  ProcessRunner ◀────────┘ (sends follow-up commands)
```

Authorization is a layer of its own between the application and the domain. The application enforces its decisions, the command bus before it handles a command and the subscription hub before it delivers a stream; aggregates never ask about access.

```text
Application     CommandBus (commands)        Subscriptions (reads)       enforce
                   │                              │
Authorization   authorize ── rules ── AccessIndex ── canRead               decide, from stored events
                   │         Access aggregate: grant, revoke              administer
                   ▼ allowed
Domain          aggregate.handle / apply, process managers                 knows nothing of access
```

## Layout

A pnpm monorepo of three packages: `@/shared` for what knows nothing of this project, `@/core` for this project's domain and application, and `@/web` for the prototype UI; beside them, `@/eslint-plugin-jsx-class` is a lint plugin, a tool apart from the layers. Within the three, code is grouped by layer, and lint checks that each layer uses only the ones below it.

```text
@/web                          UI
@/core/app/{server,client}     this project's application: subscription hub, access control
@/core/authz                   this project's authorization: roles, scope relations, rules
@/core/infra                   this project's infrastructure (none yet)
@/core/domain                  this project's domain
@/shared/core/app/{server,client}  generic application: command bus, process runner, replica
@/shared/core/authz            generic authorization: role ladder, access aggregate, scope index, authorizer
@/shared/core/infra            generic infrastructure: event store
@/shared/core/es               event sourcing core
@/shared/{fn,type}             utilities
```

| Path | Contents |
| --- | --- |
| `@/shared/core/es` | The event sourcing core, taken from legacity_util `packages/shared/src/core/es` with `causationId`, `correlationId` and `actor` added to the metadata. `Actor`: a user, a guest (anonymous, by the guest ID the server issued) or the system; `Actor.same` tells whether two are the same user or guest. `runtime`: the types both sides use to carry commands and events (`AnyCommand`, `StoredEvent`, `AnyAggregate`, process inputs) |
| `@/shared/core/infra` | The event store contract, with an in-memory store |
| `@/shared/core/authz` | The authorization engine, which knows no aggregate. `RoleLadder`: roles in order, each including the ones before it. `createAccess`: the aggregate of the grants on a scope, which always keeps an owner. `createScopeIndex`: the scope tree, the grants and the creator of each ID, from the relations a project tells of its events, with an `elevate` rule for roles such as a creator's; `roleOf` and `canRead`. `createAuthorizer`: decides by rules by target and command kind, fail-closed, and allows the system actor |
| `@/shared/core/app` | `server`: the command bus, the process runner, and the guest registry, which issues each guest a secret token and a separate public ID. `client`: the replica, its confirmed state with its pending and rejected commands as layers, and `Layers`, which finds the layer each part of a state comes from |
| `@/shared/{fn,type}` | `uuidv7` and type utilities |
| `@/core/domain` | IDs; `text`: pieces and placement as pure functions; the aggregates (`section`, `document`, `referent`, `link`, `workspace`); `move`: the cross-section move as a pure process manager; `readModel`: the piece index and the discovery index that answers which IDs to read; `aggregates.ts`: the registry of the domain's aggregates by stream kind |
| `@/core/authz` | This project's authorization on the engine: `Role`, `Access`, `AccessIndex` (the scope relations of sections, documents, referents and links, and the creator rule for comments), and `Policy` (the rules of each command, and `canRead`) |
| `@/core/app` | `common/aggregates.ts`: the domain's aggregates and `access`, for the server and the client. `server`: access control over the store, the subscription hub, and the integration test. `client`: `LocalAnswers`, the IDs the client's own streams add to the answer of a discovery query |
| `@/web` | The prototype web frontend (below) |
| `@/eslint-plugin-jsx-class` | The Oxlint plugin that formats JSX classes and attributes, taken from legacity_util; its rules are in its [README](../packages/eslint-plugin-jsx-class/README.md) |

- **Imports** are by path, such as `@/shared/core/es/DomainEvent`; each package's `tsconfig.json` maps these paths to the sources and references the packages it uses.
- **Layers:** `pnpm lint:boundaries` runs eslint-plugin-boundaries as an oxlint JS plugin, with `import/no-cycle`. The domain uses only the event sourcing core; authorization adds the domain and the generic authorization; infrastructure adds the domain and the generic infrastructure; the application of a side adds authorization, the infrastructure and the generic application of the same side, so a client never uses a server layer. `@/shared` never uses `@/core`, and every layer may use `@/shared/{fn,type}`. Test files may use every layer of `@/shared` and `@/core`, for tests that drive a server and replicas together. The rules are in `.oxlintrc.boundaries.json`.

## Data

- **Text** is pieces plus placement. A piece is written once by `textWritten` and never changes. A section's state is only its placement: ranges of pieces, each visible, removed, or moved out to another section. Removed and moved-out ranges stay as tombstones, so every character a command can refer to is still found.
- **Characters** are referred to as piece ID plus code point offset. Commands use these, never offsets into the section, so a command keeps its meaning when others are accepted before it; the server orders the commands of each section, so no CRDT merge is needed.
- **Links** are the one structure for annotations, marks, tags and relations: a source and a target, each a referent, a document, or a text span, plus a free-text kind. A text span also names the section it was selected in, for access control; rendering reads only its characters.
- **Referents** have a kind, a label, and aliases with their own IDs. A referent's details are a document that a `describedBy` link from the referent points at, created together with the referent, so details are text like any other. A comment is a referent of kind `comment`, labeled with the span it annotates, with its text in its details.
- **Workspaces and access:** every document and referent names its parent, so each one reaches a workspace: a document belongs to a workspace or to the referent its details describe, a referent to a workspace or, for a comment, to the document it annotates, and a section to its document. The roles granted on a scope, to users and to the groups `everyone` (readers who are not signed in included) and `signedIn`, are kept by the `Access` aggregate of the scope's ID, which always keeps an owner and never lets a group be one.

## Flow

- **Command bus:** sets the actor its caller gives, in place of any the command names, asks `authorize` whether the actor may send the command, then loads the aggregate from its stream, handles the command, and appends the events with `causationId` set to the command ID. A command whose events are already stored is answered with those events, so retries take effect once. `expectedRevision` is checked only when a command carries it. Just before appending, the bus compares the access index with the one it decided on, and decides again when they differ, so events are appended only on a decision that has taken in every event stored before them; a command that keeps meeting changes fails as `contended`. The comparison and the append run in one turn on the in-memory store.
- **Access control:** the access index follows the stored events: the scope tree, the grants, and the creator of each ID. The policy decides by the actor's strongest role on the command's scope or above it, from their own grant, the `signedIn` grant when they are signed in, and the `everyone` grant; an anonymous actor holds only the last, and creating a workspace or opening a scope's access needs a signed-in user; a commenter's own comment and its details are theirs to change, a guest's as well as a user's, by the creator's kind and ID, and a text link end must be visible in the section it names. Commands of a process manager are sent as the system actor, which the policy allows, since the command that started the process was checked. The roles are in the [glossary](Glossary.md).
- **Subscriptions:** a connection to the hub subscribes to streams from a version and watches discovery queries, such as the links on a section or the referents of a workspace, whose answers are the IDs it may read. The hub delivers only the subscribed streams the actor may read, checked at each delivery and resumed from the last version delivered, so a grant lets the missed events through. When a reader loses access to a stream they were sent, the hub tells them to forget it, and sends it from its first event if access returns; each answer is recomputed after every stored event. Events that place moved pieces carry the pieces' texts.
- **Process runner:** feeds stored events to a process manager and sends the commands it returns, with IDs derived from the process, so a resent command is recognized. Rejections are fed back as inputs.
- **Cross-section move:** `beginMoveOut` in the source records the visible spans; the process places them in the target (`placeRange`), then turns them into forwarding tombstones in the source (`completeMoveOut`). If the target rejects, the source is unchanged.
- **Replica:** a stream's state on the client is layers: the confirmed state, then the state after each pending command, then after each rejected one. Its view, which commands are predicted on, is the confirmed state with the pending commands; its read, which only shows, goes through every layer, and a rejected command that no longer applies changes nothing. Server events advance the confirmed state and drop the commands they confirm; a rejected command moves to the rejected layers until it is sent again or discarded. A replica reads its stream before following new events, and refuses a gap in versions.
- **Origins:** a read tells where its state comes from: `fresh` from a subscribed stream, `cache` from one held without a subscription, or the `pending` or `rejected` command that brought it. A part of a state, such as a character of a section, comes from the layer it first shows in, and is removed by the layer it stops showing in. Views read every state alike, and only what shows a status asks for its origin.
- **Local answers:** the answer of a discovery query is the server's, followed by the streams the client holds with no confirmed state whose read answers it, such as a link from text whose creation is pending or rejected. A query about such a stream is answered at once, without the server's answer, since the server stores nothing that names a stream it has not stored.

## Web Prototype

`@/web` is a page for trying the model before there is a network server: it runs the command bus, the in-memory store, access control and the move runner inside the page (`LocalServer`), and connects clients to them, side by side over the same section. The seed makes client A the owner of the workspace and B an editor; more panes can be added, signed out, and each pane signs in or out by replacing its session with a new one. A signed-out pane is a guest: it keeps the token the server issued in `localStorage`, under a key of its own since each pane stands for a browser, so it comes back as the same guest while the page's server lives.

| Part | Role |
| --- | --- |
| `LocalServer` | `dispatch` and `connect` (a connection to the subscription hub): the two operations a WebSocket connection will carry. `signInAsGuest` answers a guest token with the guest it names, or a new guest. `follow` replays and follows every stored event, for the server's event log |
| `ClientSession` | One client, sending as the user named after it or as its guest: a replica per stream, the piece text it has seen, and a connection with a latency and an offline switch. Commands are predicted at once and sent one at a time, in order; events are delivered in the order they were stored. It reads only the streams that something retains, and keeps a stream subscribed while it has pending commands and for a grace period after the last release (3 s), so a view opened again is not read anew; a stream subscribed again resumes after the version it has. A stream the server says to forget is dropped with its pending commands and the text of the pieces only it brought. Each stream is read through its view, or its read with its origin, and a query's answer includes the local answers. A rejected command is kept with its target, in its replica's rejected layers, until it is sent again, as a new command with the same payload, or discarded. The commands of one operation, such as an annotation, are submitted as a flow sharing a correlation ID, and the rejected commands of a flow are sent again or discarded together, in the order they were sent |
| `EditableText` | The text of a section, edited in place in one `contenteditable="plaintext-only"` element that also shows its annotations. While the draft is dirty the browser edits the element freely; the draft is committed when typing pauses, when the element loses focus, or when the caret is moved by the pointer or a navigation key, never during IME composition, as the commands of `VisibleText.diff` against the text it started from. The runs are rendered in a root of their own, rebuilt after a commit and after a change from elsewhere while the element holds the selection, which is restored; the browser's undo is off. The client's own edits show their status in the text: pending writes faded, removals not yet accepted struck through in place, rejected writes in the warning color struck through in gray, and the text of rejected removals dimmed and struck through in the warning color, each showing in a popover while hovered the icon buttons to send it again or discard it. What is shown only for a status is marked `data-status-only` and not editable, and reading the text and the caret skips it |
| `ui/subscription` | `SubscriptionProvider` gives the components of a pane its session; `useAggregates` retains the streams a component shows while it lives, and `useWatch` watches a discovery query. A section retains its links and the referents of its marks; a tooltip reads a referent's details only while it is open, through every layer when its mark has a status; its summary is an async memo, pending until the details' document and sections have arrived, read under `<Loading>`, which shows that they are loading |
| `notes` | `Annotate`: the commands of each way to annotate a span (link to an existing referent, optionally adding the span as an alias; a new topic; a comment), sent in order from the client with IDs it generates. `Referents`: lookups over the IDs they are given, such as the document of a referent's details, the summary (the first 80 characters of the details), candidates for a span by label and alias, and the text of a mention; `placeChain` names the streams from a section up to its workspace. `Grants`: the roles on a scope, and a user's role through scopes from the top |
| `ClientPane` | One client's controls: signing in and out, the guest ID when signed out, its connection, its role on the section (the strongest granted on the workspace or the document, to the user or to their groups), and the settings of the roles; rejected commands show the reason of the last one |
| `AccessPanel` | The roles on the workspace and on the document of the section. An owner grants, changes and revokes them for everyone, for signed-in users, and by user, and opens a document's own access; a document's roles add to the ones it inherits, which are shown beside them. Others see the roles read-only |
| `SectionView`, `ReferentDetail` | A section to edit and annotate: its `EditableText`, with the status of the client's edits (`EditStatus`: the characters each layer of the section's placement adds or removes) and of its annotations (the origin of each link from the section's text; their tooltips say that they are being sent, or give the reason with the buttons to resend or discard the flow, and show the label and text of a rejected annotation from its rejected commands), with tooltips on its annotated spans and a bubble menu at the top right of text selected in it, and the annotate panel below it; the detail view of a referent, whose details are shown as `SectionView`s, so they can be annotated too |
| `ui/popover`, `TextTip` | The popover of legacity_util `shared-web`, with an anchor that may be a selected range and a choice of placement function, and a tooltip on a span of text made from its `InfoTip` |
| `ui/bubbleMenu` | `BubbleMenu`, a headless toolbar of actions on selected text: `BubbleMenu.Target` is given to any element through `as`, `BubbleMenu.Content` floats at the top right of the selection, and each `BubbleMenu.Item` gets the selection as its range, text and code point offsets in the target |
| `ui/render/Polymorphic`, `ui/Button` | `as` composition and the button, from legacity_util `shared-web` |
| `ui/icon` | The `Icon` of legacity_util `shared-web`, by Iconify name. Each icon is fetched once from the Iconify API instead of bundled, since the page runs in a browser; the icon sets are neither installed nor deployed, and an icon-only button keeps its own label for when an icon cannot be loaded |

The stack follows the NUI packages of legacity_util: Solid 2, Vite with `@solidjs/vite-plugin` in client mode (`src/App.tsx` in `src/Document.tsx`, built to a static `dist/client`), and Tailwind CSS 4 with `clsx` and `tailwind-merge`.

## Development

The dev container in `.devcontainer` provides Node.js 24, pnpm, the GitHub CLI (`gh`), and Chromium for Playwright with a CJK font, and keeps Claude Code's login and settings (`~/.claude`) in a per-container Docker volume so that they survive rebuilds. At the root, `pnpm dev` serves the web prototype at http://localhost:3000, `pnpm lint` builds the lint plugin and runs `tsc -b` and oxlint in every package, with `jsx-class/format` on the TSX of `@/web` (`packages/web/.oxlintrc.json`): classes sorted and grouped, a class chosen by a state written as a `data-*` variant, and attributes laid out one per line; `oxlint --fix` in `packages/web` applies what it can fix, `pnpm test` runs every package's tests in one vitest run, except the lint plugin's, which `pnpm test:lint-plugins` runs since they run Oxlint over many fixtures, and `pnpm test:e2e` runs the browser tests of `@/web` (`packages/web/e2e`) against the dev server, starting it if it is not running. Type tests (`expectTypeOf`) are checked by `tsc -b`, since the spec files belong to each package's project.

pnpm is pinned to 10.32.1: later 10.x versions reject `@/<name>` as a dependency name.
