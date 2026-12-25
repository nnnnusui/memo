# Architecture

The domain is pure TypeScript: each aggregate is a `handle` (command to events) and an `apply` (event to state), built with the event sourcing core in `src/core/es`. Around it, the server side stores events and runs process managers, and the client side predicts its own commands until the server confirms them. Everything runs in memory for now; the design and its open questions are in [requirements](requirements.md).

```text
client                         server
Replica ──command──▶ CommandBus ──▶ validate ──▶ authorize ──▶ check ──▶ aggregate.handle ──▶ EventStore.append
   ▲                                                  ▲                                          │
   │                                    AccessIndex ◀─┼──────────────────────────────────────────┤
   └──── events of subscribed streams ◀─────────────── Subscriptions ◀───────────────────────────┤
                                                               ProcessRunner ◀───────────────────┘ (sends follow-up commands)
```

Authorization is a layer of its own between the application and the domain. The application enforces its decisions, the command bus before it handles a command and the subscription hub before it delivers a stream; aggregates never ask about access, and access control decides by roles alone. The rules of the domain that read another aggregate are the aggregate's `check`, which the bus runs after `authorize`.

```text
Application     CommandBus (commands)        Subscriptions (reads)       enforce
                   │                              │
Authorization   authorize ── rules ── AccessIndex ── canRead               decide, from stored events
                   │         Access aggregate: grant, revoke              administer
                   ▼ allowed
Domain          check / handle / apply, process managers                   knows nothing of access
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
@/shared/{fn,type,logging}     utilities and logging, usable from every layer
```

| Path | Contents |
| --- | --- |
| `@/shared/core/es` | The event sourcing core, taken from legacity_util `packages/shared/src/core/es` with `causationId`, `correlationId`, `idempotencyKey` and `actor` added to the metadata. `Actor`: a user, a guest (anonymous, by the guest ID the server issued) or the system; `Actor.same` tells whether two are the same user or guest, and `Actor.is` whether two are one actor, the system included. `Facts`: what every stream tells of itself apart from its aggregate's state, read from the metadata of its events: its revision, who created it and when, and who changed it last and when. `runtime`: the types both sides use to carry commands and events (`AnyCommand`, `StoredEvent`, `AnyAggregate`, process inputs) |
| `@/shared/core/infra` | The event store contract, with an in-memory store |
| `@/shared/logging` | Logging on LogTape, from legacity_util `packages/shared/src/logging`: `defineLogModule` gives a module its loggers under its name, and `configureLogging`, called once from the entry of a product, sets each module's level and sink. Until then, loggers log nothing; LogTape is re-exported, so the packages that log need not depend on it |
| `@/shared/core/authz` | The authorization engine, which knows no aggregate. `RoleLadder`: roles in order, each including the ones before it. `createAccess`: the aggregate of the grants on a scope, which always keeps an owner. `createScopeIndex`: the scope tree, the grants and the creator of each ID, from the relations a project tells of its events, with an `elevate` rule for roles such as a creator's; `roleOf` and `canRead`. `createAuthorizer`: decides by rules by target and command kind, fail-closed, and allows the system actor |
| `@/shared/core/app` | `server`: the command bus, with its `check` hook, the process runner, and the guest registry, which issues each guest a secret token and a separate public ID. `client`: the replica, its confirmed state with its pending and rejected commands as layers, and `Layers`, which finds the layer each part of a state comes from |
| `@/shared/{fn,type}` | `uuidv7` and type utilities |
| `@/core/domain` | IDs, with `Details`, the ID of a referent's details; `Checks.ts`, the rules across aggregates; and `aggregates.ts`, the registry of the domain's aggregates by stream kind with their validators and checks, above four flat folders. `model`, the core data: pieces and the characters they address, the `referent`, `link` and `document` aggregates, the closed kinds of referent and link and the system's styles (`Vocabulary`), and the removal of a section as a pure process manager. `editing`, what concurrent editing needs: the `textChunk` aggregate, placement as pure functions, the cross-chunk move as a pure process manager, and the piece index. `space`: the `workspace` aggregate. `readModel`: the discovery index that answers which IDs to read, the name index that derived names are read from, and the relation graph |
| `@/core/authz` | This project's authorization on the engine: `Role`, `Access`, `AccessIndex` (the scope relations of text chunks, documents, referents and links, and the creator rule for comments), and `Policy` (the rules of each command, and `canRead`) |
| `@/core/app` | `common/aggregates.ts`: the domain's aggregates and `access`, for the server and the client. `server`: access control over the store, the subscription hub, and the integration test. `client`: `LocalAnswers`, the IDs the client's own streams add to the answer of a discovery query |
| `@/web` | The prototype web frontend (below) |
| `@/eslint-plugin-jsx-class` | The Oxlint plugin that formats JSX classes and attributes, taken from legacity_util; its rules are in its [README](../packages/eslint-plugin-jsx-class/README.md) |

- **Imports** are by path, such as `@/shared/core/es/DomainEvent`; each package's `tsconfig.json` maps these paths to the sources and references the packages it uses.
- **Layers:** `pnpm lint:boundaries` runs eslint-plugin-boundaries as an oxlint JS plugin, with `import/no-cycle`. The domain uses only the event sourcing core, and within it, the model uses no other folder, editing uses the model, and read models use both; authorization adds the domain and the generic authorization; infrastructure adds the domain and the generic infrastructure; the application of a side adds authorization, the infrastructure and the generic application of the same side, so a client never uses a server layer. `@/shared` never uses `@/core`, and every layer may use `@/shared/{fn,type}`. Test files may use every layer of `@/shared` and `@/core`, for tests that drive a server and replicas together. The rules are in `.oxlintrc.boundaries.json`.

## Data

Referents are what text is about, documents are their bodies, and links join text and referents; aggregates refer to each other by ID only, each reference held one way. Solid arrows are references by ID, `*--` is a value held in the state, `<|--` is a state of the referent by its kind, and the dotted arrow is an ID derived from another.

```mermaid
classDiagram
  direction LR

  class Referent {
    <<union by kind>>
    id: ReferentId
    label?: string
    derivedName?: string
    aliases: AliasId → string
    deleted: boolean
  }
  class Topic {
    kind: topic
    parent: workspace
    asRelation?: true
  }
  class Memo {
    kind: memo
    parent: workspace
  }
  class Comment {
    kind: comment
    parent: document
  }
  class Section {
    kind: section
    parent: document
  }
  class Document {
    id: DocumentId, derived
    blocks: Block[]
  }
  class Block {
    <<union>>
    id: BlockId
    text: chunk, style?: StyleRef
    embed: referent
  }
  class Link {
    id: LinkId
    kind: refersTo | relation | inverseOf | subRelationOf
    source: LinkEnd
    target: LinkEnd
    relation?: ReferentId
    deleted: boolean
  }
  class LinkEnd {
    <<union>>
    text: chunk, start, end
    referent: id, alias?
  }
  class Piece {
    id: PieceId
    text: string
  }
  class CharRef {
    piece: PieceId
    offset: number
  }
  class StyleRef {
    <<union>>
    system: heading | list | quote
    referent: id
  }
  class TextChunk {
    <<editing>>
    document: DocumentId
    placement: spans of pieces
    lineStyles: line break → StyleRef
  }
  class Workspace {
    <<space>>
    name: string
  }

  Referent <|-- Topic
  Referent <|-- Memo
  Referent <|-- Comment
  Referent <|-- Section
  Topic --> Workspace : parent
  Memo --> Workspace : parent
  Comment --> Document : parent
  Section --> Document : parent
  Referent ..> Document : details, by Details.of
  Document *-- Block : blocks
  Block --> TextChunk : text.chunk
  Block --> Referent : embed.referent (section)
  Block *-- StyleRef : text.style
  Link *-- LinkEnd : source / target
  Link --> Topic : relation (asRelation)
  LinkEnd --> TextChunk : text.chunk, where selected
  LinkEnd --> CharRef : text.start / end
  LinkEnd --> Referent : referent.id
  CharRef --> Piece : piece
  TextChunk --> Document : document
  TextChunk --> Piece : placement
  TextChunk --> TextChunk : placement, movedOut.to
  TextChunk *-- StyleRef : lineStyles
  StyleRef --> Referent : referent.id
```

- **Rules of the model:** an ID is the identity of an entity and nothing else; what the system does with a thing is its kind, a closed literal union (`Vocabulary`), and what users extend, such as relations and styles, is a vocabulary of referents, named by ID; where the two meet, the reference is a tagged union, such as `StyleRef`. A reference is a field when it is single-valued and says what a thing is or where it belongs, such as a referent's parent or a link's relation; every other relation between referents is a link. The domain holds nothing for access control.
- **Kinds of lines**, such as a list item or a quote, are held by the text chunk in `lineStyles`, keyed by the line break that ends the line and naming a style, so typing anywhere in the line keeps it and it is ordered with the text; a cross-chunk move carries the kinds of the lines it moves. A style is a `StyleRef`: one of the system's, `heading`, `list` and `quote`, which are no referents of a workspace, or a referent.
- **Text** is pieces plus placement. A piece is written once by `textWritten` and never changes. A text chunk's state is only its placement: ranges of pieces, each visible, removed, or moved out to another text chunk. Removed and moved-out ranges stay as tombstones, so every character a command can refer to is still found.
- **Characters** are referred to as piece ID plus code point offset. Commands use these, never offsets into the text chunk, so a command keeps its meaning when others are accepted before it; the server orders the commands of each text chunk, so no CRDT merge is needed.
- **Links** are the one structure for annotations, marks, tags and relations: a source and a target, each a referent or a text span, plus a kind the system behaves on (`LinkKind`); a document is no end, as each is the details of a referent. A text span also names the text chunk it was selected in, where the mention was made, which no aggregate rewrites: access control checks the role there, and where the span is now is found from it by following the moved-out tombstones of its start, each naming the chunk the text moved to (`Placement.trail`), as the relation graph does to find the span's subject. Rendering reads only its characters, and a mark's tooltip reads the chunk it is shown in. The relation a link states is a field of its own, `relation`, the ID of a referent, so a user who renames or deletes a relation cannot break the kinds. Only a `relation` link has one, and it must.
- **Relations** are topics marked as relations (`asRelation`), such as 父親, so one concept is both a topic, annotated and described like any other, and a relation that labels `relation` links between two referents, so the relations of a pair are held in one place however many spans mention one from the other. A comment is promoted one way, to a topic of the workspace of the document it comments on, which moves it there in the scope tree and among the workspace's referents. A topic is marked as a relation, and unmarked again once no link is labeled with it or defines its properties: the detail view unmarks an unused one at once, and lists the links that use one in a dialog, to be removed there first. A pair may have several relations; the same one is not stated twice when the client reads it already, and the graph merges two that clients state at once. An annotation that states a relation sends a `refersTo` link, which only mentions, and a `relation` link from the referent whose details hold the span. The properties of relations are links between them: `inverseOf`, which holds both ways, and is a self link for a symmetric relation, and `subRelationOf`.
- **Referents** have a kind, an optional label, and aliases with their own IDs; one without a label is shown by the name derived from its body, else by what its kind is called, such as 無題のメモ. The aggregate is a part per state, `absent`, `topic`, `relation` (a topic marked as one), `comment`, `memo`, `section` and `deleted`, so a command a state does not take, such as promoting a topic, is refused as unsupported; each kind has the parent it may have, a workspace for a topic or a memo and a document for a comment or a section, which the validator of `create` checks. A referent's details are the document whose ID `Details.of` derives from the referent's, its UUID v7 with the version digit made 8, so neither holds the other's ID and text is followed up to its referent without a query; whether a referent has details is whether that document exists, and every document is the details of a referent. A comment is a referent of kind `comment`, labeled with the span it annotates, with its text in its details. A memo is a referent of kind `memo`, a page of its workspace, created without a label or a heading: its details are its text, so it is named by its heading once its first block is made one, else by its first line. Writing a memo, and creating one, needs editor, as text does, while the details of other referents need annotator. A memo is the subject of the spans in its text, so a topic lists what the memo says of it among its mentions, but no relation is stated from a memo; memos are left out of the default candidates of a span and of a relation map unless asked for.
- **Documents** are the body of their referent as an ordered list of blocks, each with its own ID: a text block, a text chunk with an optional style such as the system's heading, or an embed of a referent, shown in place, so a document is placed, styled and reordered by commands on the document alone. Its blocks are the order of the body, and each text chunk's `document` its membership, set once; a text block names only a chunk of its own document. A section is a referent of kind `section`, headed or not, whose details are its body: it belongs to the document it is first embedded in, whose roles it inherits, and stays out of the workspace's referents. An embed is a reference, so a section may be embedded elsewhere too; removing its embed from the document it belongs to deletes it, by the `SectionRemoval` process, while removing one elsewhere only removes the reference.
- **Workspaces and access:** every document and referent reaches a workspace: a document belongs to the referent it is the details of, a referent to a workspace or, for a comment or a section, to the document it annotates or belongs to, and a text chunk to its document. The roles granted on a scope, to users and to the groups `everyone` (readers who are not signed in included) and `signedIn`, are kept by the `Access` aggregate of the scope's ID, which always keeps an owner and never lets a group be one.

## Flow

- **Command bus:** sets the actor its caller gives, in place of any the command names, refuses a target or a command whose ID is not a UUID and validates the command with its aggregate's `validate`, answering an invalid one with `invalid` and its issues before anything reads it, asks `authorize` whether the actor may send the command, then loads the aggregate from its stream, runs its `check`, which answers a failed rule as `rejected`, handles the command, and appends the events with `causationId` set to the command ID and the command's `idempotencyKey`, if any. A command with a key that the target's stream already holds from the same actor is answered with the events it led to, so a command sent again takes effect once; a key another actor used first neither blocks nor answers it. `expectedRevision` is checked only when a command carries it. Just before appending, the bus compares the access index with the one it decided on, and decides again when they differ, so events are appended only on a decision that has taken in every event stored before them; a command that keeps meeting changes fails as `contended`. The comparison and the append run in one turn on the in-memory store.
- **IDs of commands and events:** a command's ID identifies the command and is a UUID that its sender generates, a client or the process runner, new for each command; replicas find the commands that events confirm by their `causationId`. Deduplication is asked for by `idempotencyKey` alone. An event's ID is made by the command bus only, as only the server makes events; a replica's predicted events have local IDs that are never sent or stored. Nothing about who may send a command rests on an ID being hard to guess: the server sets the actor from the connection, and the policy decides by it.
- **Command validation:** each aggregate's validator is written by Typia from the union of commands its entity handles (`SentCommand`: `CommandFromDomainEntity` without brands, each ID in it a UUID, its own included), first its kind alone, then the whole command, refusing properties its type does not name, since a payload is stored in its events as it is. Every ID a client sends is a UUID, so no one claims an ID the system derives in another form. `@/shared` takes any validator of the Standard Schema and depends on no library.
- **Domain checks:** the rules that read another aggregate than the one a command is sent to, or the facts of a stream, are the aggregate's `check` (`Checks`), given the facts of the target's stream and a loader of other aggregates' states and facts: a document's text block names a text chunk of that document (`notInDocument`), and a link's text end, as it is created or its source changed, is visible in the text chunk it names (`spanNotVisible`). The bus runs a check on every attempt, so a retry decides on the state it then loads.
- **Access control:** the access index follows the stored events: the scope tree, the grants, and the creator of each ID. The policy decides by the actor's strongest role on the command's scope or above it, from their own grant, the `signedIn` grant when they are signed in, and the `everyone` grant; an anonymous actor holds only the last, and creating a workspace or opening a scope's access needs a signed-in user; a commenter's own comment and its details are theirs to change, a guest's as well as a user's, by the creator's kind and ID, until it is promoted to a topic, which needs annotator on the workspace that holds it, and a text link end needs the role on the text chunk it was selected in, which stays the link's scope when the text moves later, as the scope tree has one parent per node. Writing a section's body needs the role of writing the document it belongs to, and an embed needs a referent the actor may read; creating a document needs an ID of details, of a referent the index knows, and the role of writing that referent's details. The policy reads the access index only, never an aggregate's state. Commands of a process manager are sent as the system actor, which the policy allows, since the command that started the process was checked; the steps of processes (`placeRange`, `completeMoveOut`, `deleteAsPartOf`) and `deriveName` are the system's only, so no client can take the place of one. The roles are in the [glossary](Glossary.md).
- **Subscriptions:** a connection to the hub subscribes to streams from a revision and watches discovery queries, such as the links on a text chunk or the referents of a workspace, whose answers are the IDs it may read. The hub delivers only the subscribed streams the actor may read, checked at each delivery and resumed from the last revision delivered, so a grant lets the missed events through; the first delivery after a subscribe is sent even with no events, so the client knows it has caught up. When a reader loses access to a stream they were sent, the hub tells them to forget it, and sends it from its first event if access returns; each answer is recomputed after every stored event. Events that place moved pieces carry the pieces' texts.
- **Relation graph:** `RelationGraph` is pure functions over the states of links, referents, text chunks and documents, so a client builds it from the streams it holds. Its edges are those that `relation` links state, one per subject, relation and object, each with its link, and the inverse of each, derived rather than stored: the relation's own inverse, or the inverse of the nearest broader relation, so 父親 ⊂ 親 ⇔ 子 gives 子, or none. A derived edge is left out when a stated edge already gives it, by its relation or a narrower one. Mentions are edges too: an annotation associates its subject, the referent whose details hold its span, with its target, unless a stated edge already links the two. A selection keeps the edges of chosen relations and their sub-relations, and of the inverses derived from them, with the mentions that touch a referent those edges draw, around a referent to a depth. The client reads the graph of a workspace through `linksLabeled` and `linksFrom` of each relation, and for mentions `linksTo` of each referent, then the streams from each span up to its subject.
- **Process runner:** feeds stored events to a process manager and sends the commands it returns, each with a new ID and the idempotency key the process derives from its step, such as `<move>/place`, so a command sent again, or by a process rebuilt from the events, takes effect once. Rejections are fed back as inputs, with the key and the process's correlation ID.
- **Derived names:** `startNameDerivation` follows the stored events in a name index, the documents and text chunks as their aggregates apply them and the text of their pieces, and when an event changes the name a referent derives, the first line of its body's heading block, else of its first text block, cut to 80 characters, sends it `deriveName` as the system actor, which only the system may send. It sends only when the name differs from the one the referent holds, so typing further in sends nothing, and it reads what the server stored, so the name follows the final text. A referent is shown by its label, else its derived name, else what its kind is called.
- **Section removal:** `SectionRemoval` reads each `blockRemoved` of an embed, which carries what the block held, and sends the referent `deleteAsPartOf` with the document; the referent deletes itself only when it belongs to that document and refuses otherwise, so the process holds no state and reads nothing else.
- **Cross-chunk move:** `beginMoveOut` in the source records the visible spans; the process places them in the target (`placeRange`), then turns them into forwarding tombstones in the source (`completeMoveOut`). If the target rejects, the source is unchanged.
- **Replica:** a stream's state on the client is layers: the confirmed state, then the state after each pending command, then after each rejected one. Its view, which commands are predicted on, is the confirmed state with the pending commands; its read, which only shows, goes through every layer, and a rejected command that no longer applies changes nothing. Server events advance the confirmed state and drop the commands they confirm; a rejected command moves to the rejected layers until it is sent again or discarded. A replica reads its stream before following new events, and refuses a gap in revisions.
- **Origins:** a read tells where its state comes from: `fresh` from a stream the server has caught the client up with since it subscribed, `cache` from one it holds without that, unsubscribed or not caught up yet, or the `pending` or `rejected` command that brought it. A part of a state, such as a character of a text chunk, comes from the layer it first shows in, and is removed by the layer it stops showing in. Views read every state alike, and only what shows a status asks for its origin.
- **Local answers:** the answer of a discovery query is the server's, followed by the streams the client holds with no confirmed state whose read answers it, such as a link from text whose creation is pending or rejected. A query about such a stream is answered at once, without the server's answer, since the server stores nothing that names a stream it has not stored. The last answer of a query is kept after its watch stops; watched again, it answers at once as `cache`, and is `fresh` once the server answers the new watch.

## Web Prototype

`@/web` is a page for trying the model before there is a network server: it runs the command bus, the in-memory store, access control and the move runner inside the page (`LocalServer`), and connects clients to it. It has two pages, chosen by the hash of the URL as the build is a static shell: the notebook at `/`, one client signed in as A, and the prototype at `#/prototype`, clients side by side over the same text chunk. Each starts a server of its own with the same seed: a memo with a topic it mentions, with client A the owner of the workspace and, in the prototype, B an editor, and sample relations: a family, a friend, and the OSI reference model; more panes can be added, signed out, and each pane signs in or out by replacing its session with a new one. A signed-out pane is a guest: it keeps the token the server issued in `localStorage`, under a key of its own since each pane stands for a browser, so it comes back as the same guest while the page's server lives.

| Part | Role |
| --- | --- |
| `LocalServer` | `dispatch` and `connect` (a connection to the subscription hub): the two operations a WebSocket connection will carry. `signInAsGuest` answers a guest token with the guest it names, or a new guest. `follow` replays and follows every stored event, for the server's event log |
| `ClientSession` | One client, sending as the user named after it or as its guest: a replica per stream, the piece text it has seen, and a connection with a latency, 0 ms unless a pane or a test sets one, and an offline switch. Commands are predicted at once and sent one at a time, in order; events are delivered in the order they were stored. It reads only the streams that something retains, and keeps a stream subscribed while it has pending commands and for a grace period after the last release (3 s), so a view opened again is not read anew; a stream subscribed again resumes after the revision it has. A stream the server says to forget is dropped with its pending commands and the text of the pieces only it brought. Each stream is read through its view, or its read with its origin, and a query's answer includes the local answers. A rejected command is kept with its target, in its replica's rejected layers, until it is sent again, as a new command with the same payload, or discarded. The commands of one operation, such as an annotation, are submitted as a flow sharing a correlation ID, and the rejected commands of a flow are sent again or discarded together, in the order they were sent |
| `EditableText` | The text of a text chunk, edited in place in one `contenteditable="plaintext-only"` element that also shows its annotations. While the draft is dirty the browser edits the element freely; the draft is committed when typing pauses, when the element loses focus, or when the caret is moved by the pointer or a navigation key, never during IME composition, as the commands of `VisibleText.diff` against the text it started from. The runs are rendered in a root of their own, rebuilt after a commit and after a change from elsewhere while the element holds the selection, which is restored; the browser's undo is off. The client's own edits show their status in the text: pending writes faded, removals not yet accepted struck through in place, rejected writes in the warning color struck through in gray, and the text of rejected removals dimmed and struck through in the warning color, each showing in a popover while hovered the icon buttons to send it again or discard it. What is shown only for a status is marked `data-status-only` and not editable, and reading the text and the caret skips it. Events from the tooltips of its marks, which Solid hands on from their portal, are ignored, so typing in a tooltip does not edit the text |
| `ui/subscription` | `SubscriptionProvider` gives the components of a pane its session; `useAggregates` retains the streams a component shows while it lives, and `useWatch` and `useWatches` watch one or several discovery queries. A text chunk retains its links and the referents of its marks; a tooltip reads a referent's details only while it is open, through every layer when its mark has a status, and once they are known, the relation graph for the referent's stated relations, shown above the summary with an arrow for their direction: first those with the referent whose details hold the span, without naming either end, each to be changed or removed by an icon, with an icon after the last to add one, then the others; its summary is an async memo, pending until the details' document and text chunks have arrived, read under `<Loading>`, which shows that they are loading. Details the client kept from an earlier opening show at once, with an indicator that they are being refreshed while any of them is `cache`, which fades in only once the refresh has taken 300 ms and stays 600 ms at least, so it never flickers. A tooltip is built once per annotated span and updates in place as the text changes |
| `notes` | `Annotate`: the commands of each way to annotate a span (link to an existing referent, optionally adding the span as an alias; a new topic; a comment), of a new memo, of a new section embedded in a document and of removing a block, each link to a referent optionally stating a relation from the span's subject by a `relation` link, and of defining relations (a new relation, a relation between two referents, an inverse, a broader relation, changing or removing a relation), sent in order from the client with IDs it generates. `Relations`: the relations of a workspace and the candidates for typed text, the queries and the streams the graph is read from, whether a relation is stated already, the subject a relation is stated from in a text chunk, none in a memo or a comment, the edges without those that touch the referents of some kinds, and the layers of a hierarchy for a map. `Referents`: lookups over the IDs they are given, such as the name a referent is shown by, the summary (the first 80 characters of the details), candidates for a span by label and alias, other than comments, memos and sections unless the kinds are given, and the text of a mention; `placeChain` names the streams from a text chunk up to its workspace. `Grants`: the roles on a scope, and a user's role through scopes from the top |
| `ui/notebook` | `NotebookView`, the notebook of a workspace: its memos above its topics on the left, with a button to add a memo; the memo opened in the middle, as `MemoEditor`, its body shown by `BodyView`; and on the right, when opened, a topic's detail view or the relation map, with the side panel of the relations in focus below. A memo opens in the middle, from the lists, the map and the marks alike, and any other referent on the right. The left column is closed and opened again by the toggle beside the title, grey while it is open, or closed by the button beside its memos; closed, it is hidden rather than removed, so it keeps its width and its share. The left column and the right one are resized by their inner edges, and the memos and the topics share the left column half and half until the edge between them changes their share, kept as a ratio so it follows the window; the widths and the share are restored when the page is opened again; each list scrolls with the scrollbar of `ui/scroll`, and a name too long for its column is cut with an ellipsis, shown whole on hover. It is edited from the start by a user who may write, with its toggle in its header |
| `ui/render/Resizable` | An element, or what `as` names, resized by dragging its edges or by the arrow keys on a focused edge, from legacity_util `shared-web`; with an `id` under a `LayoutPersistence`, its size is saved and restored |
| `logger` | The log module `web` of the frontend, its loggers under `["web", part]`, and `initLogging`, which the app calls first as it renders: the browser's console, from `debug` in development and `info` in a build |
| `ui/id`, `ui/layout` | From legacity_util `shared-web`. `Id` adds a lower snake_case segment to the ids under it, joined with `-`, so the ids follow the structure of the page, such as `notebook-lists`, and warns of an id claimed twice in one scope. `LayoutPersistence` saves the layout of the parts under it that have an id, such as a size, in `localStorage` under its storage key and the id; the notebook saves the widths of its columns and the share of its memos under `memo.layout` |
| `ClientPane` | One client's controls: signing in and out, the guest ID when signed out, its connection, its role on the text chunk (the strongest granted on the workspace or the document, to the user or to their groups), the icon button that switches it to the read-only mode, and the settings of the roles; rejected commands show the reason of the last one |
| `ui/toast`, `ui/operation` | A rejected operation is told wherever it was sent from. `ClientSession.onRejected` tells each pane of each rejection; the pane shows a toast for the first rejection of each flow, at the bottom right of the screen, outside the panes, naming its client, what was rejected (`describeOperation`), why, and the buttons to send it again or discard it. A notice icon, always in front with a badge of their count, brings the toasts out to its left and puts them away. Folded, the newest shows in front of up to two cards of its size, shifted slightly up and left, that tell there are more; they spread into a list, scrolled within a maximum height with the scrollbar of `ui/scroll`, while the focus is in them, as after a click, and stay spread when one of them is closed; hovering only holds them out. They have the page's background. They are small and quiet, as a toast is easily missed: they are where missed notices are picked up in the end, while the place an operation was sent from tells it first. They share one period of 8 s, started anew when one arrives, when the icon brings them out, or when they are left, after which they are put away. A toast has no close button: the small buttons at its top right send its operation again or discard it, either of which closes it, and once the operation is no longer rejected, the discard button only closes it. A group of buttons, such as those that promote a referent or edit its relations, sends its operations as flows through `useOperation`, and `OperationNote` beside them shows the last one being sent, or rejected with the same buttons, as the button that sent it is often replaced as its result is predicted; `ClientSession.statusOf` gives where a command or a flow stands |
| `AccessPanel` | The roles on the workspace and on the document of the text chunk. An owner grants, changes and revokes them for everyone, for signed-in users, and by user, and opens a document's own access; a document's roles add to the ones it inherits, which are shown beside them. Others see the roles read-only |
| `ReferentSearch` | A search of the referents by label and alias, listing them by label while nothing is typed, with the actions of each result: the annotate panel starts it from the selected text, and the detail view finds the other end of a relation with it |
| `TextChunkView`, `ReferentDetail` | A text chunk to edit and annotate: its `EditableText`, with the status of the client's edits (`EditStatus`: the characters each layer of the text chunk's placement adds or removes) and of its annotations (the origin of each link from the text chunk's text; their tooltips say that they are being sent, or give the reason with the buttons to resend or discard the flow, and show the label and text of a rejected annotation from its rejected commands), with tooltips on its annotated spans and a bubble menu at the top right of text selected in it, and the annotate panel below it; the detail view of a referent, whose details are shown by `BodyView`, so they can be annotated too |
| `ui/document` | `BodyView`, the body of a referent as the blocks of its document: a text block as a `TextChunkView`, sized as a heading when it is styled as one, by how deep its body is embedded, and an embed as the body of its referent, in place and one level deeper, read with the body that shows it. A referent already on the way down is not shown again, so a cycle of embeds stops at its first repeat; a deleted one shows that it was deleted, and one that is not read shows as loading, as the client cannot tell it from one on its way. Each text block is edited on its own, so a selection, the caret and an annotation stay within one block. An empty heading shows the placeholder 見出し. While the body is written, each block has a toolbar, `BlockToolbar`, floated over its top left corner as the bubble menu and the tooltips are, by `ui/popover`, shown while its block holds the focus, an embed by its frame, so that one shows at a time: it makes the first block a heading or text again, removes an embed, and adds a text block or a section, without a heading, right before its block unless it is a heading, which nothing comes before; while it is written, each body ends with buttons that add one after its last block. A block just added takes the focus, a section by its first text block. A body lays its blocks out on a grid of a gutter and the text, which the bodies embedded in it share by subgrids, so a section is not indented: its rail, a left border that focuses the embed when clicked, widens the gutter, and the rails of nested sections stand side by side in it. Backspace pressed in an empty text block, where a space or a line break counts as a character, removes it and moves the caret to the end of the text before it; a held Backspace, repeating, does not, so that holding it to clear a block stops at the empty block |
| `ui/relation` | `useRelationGraph` reads the relation graph of a workspace. `RelationMap` draws edges as an SVG graph, derived ones dashed, 未定 in the warning color, and mentions faint and dotted with no label, its nodes opening their referents. `RelationMapPanel`, opened from the pane's list of referents or the notebook's header, chooses the relations, the center and its depth, and the layout, draws mentions unless asked not to, and derived edges and memos only when asked for, as derived edges run beside the edges they come from and a memo mentions many topics. `RelationFocus` holds the referent of a pane's side panel, `RelationSidePanel`, with its relations and mentions, which the annotate panel opens on the subject of the relation it sends and the detail view opens on its referent. `RelationPicker` picks a relation by typing, or names a new one; `StatedRelationEdit` changes or removes a stated relation, in the detail view and the tooltip; `RelationProperties` shows and defines a relation's inverse and broader relations |
| `graph/Layout` | The layouts of a map, pure and the same for the same input: force-directed, each connected group laid out alone and the groups packed in rows; and layered, each node ranked below its upper ends and with the ends of its same edges, and each layer ordered by its neighbors |
| `ui/popover`, `TextTip` | The popover of legacity_util `shared-web`, with an anchor that may be a selected range and a choice of placement function, and a tooltip on a span of text made from its `InfoTip`, which stays open while the focus is inside it |
| `ui/bubbleMenu` | `BubbleMenu`, a headless toolbar of actions on selected text: `BubbleMenu.Target` is given to any element through `as`, `BubbleMenu.Content` floats above the selection, centered on where it ends, and each `BubbleMenu.Item` gets the selection as its range, text and code point offsets in the target |
| `fn/context/ReadOnly`, `ui/ButtonMutation`, `ui/EditScope` | The read-only mode, by `ReadOnly` and `ButtonMutation` from legacity_util `shared-web`: a nested `ReadOnly` replaces the outer one. An `EditMode` gives a part its own mode, read-only unless it is being edited by a user who holds a role above viewer (`ui/role`), and its `EditToggle` switches it, a pen to start editing and a check to end it, as does the selection menu of a text in it. Each pane is an `EditMode` edited from the start, with its toggle in its header; the detail view of a referent is one read from the start, with its toggle beside its label, for a user who may write on its workspace and the document of a comment; an `EditScope` is one read from the start with its toggle beside it, as the relations of the pair in a tooltip are. While read-only, the means of editing are not drawn (`Editable`): the text is not editable, and the forms and buttons that change referents and relations are hidden, or name the relation in place of its select; a button that changes state and stays drawn, such as sending a rejected operation again, is a `ButtonMutation` and disabled, while discarding one is not, as it drops only the client's own operation. Annotating changes links rather than the text, so the selection menu and the annotate panel work while the text is read, for a user who may write. The access settings are not content, and stay |
| `ui/render/Polymorphic`, `ui/Button` | `as` composition and the button, from legacity_util `shared-web` |
| `ui/scroll`, `fn/createElementSize` | The `Scroll` of legacity_util `shared-web`: a viewport with its own scrollbar, a track and a thumb in its parts, for where the browser's scrollbar is too heavy |
| `ui/icon` | The `Icon` of legacity_util `shared-web`, by Iconify name. Each icon is fetched once from the Iconify API instead of bundled, since the page runs in a browser; the icon sets are neither installed nor deployed, and an icon-only button keeps its own label for when an icon cannot be loaded |

The stack follows the NUI packages of legacity_util: Solid 2, Vite with `@solidjs/vite-plugin` in client mode (`src/App.tsx`, which picks a page of `src/page`, in `src/Document.tsx`, built to a static `dist/client`), and Tailwind CSS 4 with `clsx` and `tailwind-merge`.

## Development

The dev container in `.devcontainer` provides Node.js 24, pnpm, the GitHub CLI (`gh`), and Chromium for Playwright with a CJK font, and keeps Claude Code's login and settings (`~/.claude`) in a per-container Docker volume so that they survive rebuilds. At the root, `pnpm dev` serves the web prototype at http://localhost:3000, `pnpm lint` builds the lint plugin and runs `tsc -b` and oxlint in every package, with `jsx-class/format` on the TSX of `@/web` (`packages/web/.oxlintrc.json`): classes sorted and grouped, a class chosen by a state written as a `data-*` variant, and attributes laid out one per line; `oxlint --fix` in `packages/web` applies what it can fix, `pnpm test` runs every package's tests in one vitest run, except the lint plugin's, which `pnpm test:lint-plugins` runs since they run Oxlint over many fixtures, and `pnpm test:e2e` runs the browser tests of `@/web` (`packages/web/e2e`) against the dev server, starting it if it is not running; a test of what shows while a message is on its way, such as a pending annotation, gives its panes a latency only for the steps about it (`withLatency`). Type tests (`expectTypeOf`) are checked by `tsc -b`, since the spec files belong to each package's project.

pnpm is pinned to 10.32.1: later 10.x versions reject `@/<name>` as a dependency name.

Typia's validators are written at build time by its transform through ttsc, which `develop/typia.ts` adds to the Vitest config and the Vite config of `@/web`, on the modules that mention typia only, as each transform waits for the type check of its project. The first run builds Typia's native plugin (a minute or more on a cold Go cache); later runs reuse it.
