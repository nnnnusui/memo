# Architecture

## Overview

Text, what it is about, and how things relate are a few small aggregates that refer to each other by ID, and every change to them is an event. A server decides each change on one side and answers reads on another, and each client predicts its own changes with the same domain code. Everything between two aggregates is consistent only eventually, so each can be decided, stored and scaled alone. The terms are in the [glossary](Glossary.md), and what the product has to do in the [requirements](requirements.md).

### Design Decisions

| Decision | Why |
| --- | --- |
| Every change is a command to one aggregate, which answers with events | One order per aggregate is all that concurrent editing needs, and history, sync and read models come from the same events |
| The domain is pure: `handle` (command to events) and `apply` (event to state) | The server and the clients run the same code, and a command can be run again whenever the state under it changes |
| An aggregate is as large as the rules that must hold at every moment, and no larger | What is apart is edited in parallel; every other rule tolerates being broken for a while |
| Text is immutable pieces and a placement of them, and characters have IDs | Links and concurrent commands keep their meaning however the text is edited or moved |
| Links are the one structure for annotations and relations | One mechanism is synced, permitted and drawn, and all of them can be annotated in turn |
| An ID only identifies, what the system behaves on is a closed set of kinds, and what users extend is referents | No user can own, rename or delete a meaning that the system relies on |
| Commands and queries are apart, down to their storage | Reads scale and change apart from commands, for a copy of each stream and a read that may lag |
| Who may do what is a layer of its own, by an access that many IDs share | A decision reads one assignment and one access, and nothing that the ID is in; no aggregate holds who may change it |
| Effects across aggregates are sent until accepted, and take effect once | A failure between two aggregates delays what follows, and never loses or repeats it |

### Data Flow

A command goes down the command side, and its events come back up through the query side; the client shows its own change meanwhile. A thin arrow is a call that is answered, a thick one is sent again until it is accepted, and a dotted one is sent once and may be lost, which shows as a gap.

```mermaid
flowchart LR
  subgraph client["Client"]
    ui["Screen"]
    replica["Replicas<br/>confirmed, pending, rejected"]
  end
  subgraph command["Command side"]
    decide["authorize → check → handle"]
    store[("Events<br/>the source of truth")]
    effects["Effects<br/>assignments, processes, names"]
  end
  subgraph query["Query side"]
    copies[("Copies<br/>states, references")]
    subscriptions["Subscriptions<br/>who may read"]
  end

  ui -->|"edit"| replica
  replica -->|"predicted state"| ui
  replica -->|"command"| decide
  decide -->|"events"| store
  store --> effects
  effects ==>|"commands, as the system"| decide
  store ==>|"outbox"| copies
  copies --> subscriptions
  subscriptions -.->|"events, answers"| replica
```

### Packages and Responsibilities

A package uses only those its arrows lead to, and lint keeps it so (`.oxlintrc.boundaries.json`). `@/shared` knows nothing of this project, and `@/core` nothing of where it runs.

```mermaid
flowchart TD
  web["@/web"] --> core
  worker["@/worker"] --> command
  server["@/server"] --> command
  server --> query["@/query"]
  web -. "in specs" .-> server
  web -- "HTTP, WebSocket" --> worker
  command["@/command"] --> core["@/core"]
  query --> core
  core --> shared["@/shared"]
```

| Package | Is responsible for | Leaves to others |
| --- | --- | --- |
| `@/shared` | Event sourcing, the command bus, processes, replicas and authorization, for any project | Every meaning of this project |
| `@/core` | The domain, its access control, and what the server and the clients agree on | Storage, transport and timing |
| `@/command` | Deciding commands, and the effects of their events | Answering reads |
| `@/query` | Answering reads and subscriptions, from the events it is sent | The store of the command side, which it cannot reach |
| `@/server` | Both sides in one process, over a store in memory | Keeping anything |
| `@/worker` | Both sides on Cloudflare, sessions and signing in | The rules, which it takes from `@/command` and `@/core` |
| `@/web` | The screen, and what a client holds and sends | Deciding: its predictions give way to the server's answers |

Within `@/shared` and `@/core`, layers build on each other: event sourcing, then the domain, then authorization, then the application, whose server and client parts do not know each other.

## Domain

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
- **A reference is a field or a link.** It is a field when it is single-valued and says what a thing is or where it belongs, such as a parent, which the child holds. Every other relation between referents is a link, many-valued, changed without touching either end, and annotated like any other.
- **The details of a referent are a document whose ID is derived from the referent's.** Text is followed up to its referent without a query, neither holds the other's ID, and no second document can claim to be the details. A document has no title, as the referent's name stands for it.
- **The order of a body is held by the document, and the membership by each text chunk.** One aggregate keeps a chunk in one place, and moving it changes that document alone. A part of a document is a section, a referent of its own embedded in it, so nesting comes from embedding and no data is nested.
- **A block that moves between documents stays the same block,** with the same text chunk or section, as annotations and the history refer to what it holds. What it holds belongs to the new document by a process, and follows that for its access.
- **The kind of a line is held by the line break that ends it,** in the text chunk, so typing anywhere in the line keeps it, and it is ordered with the text.
- **A text chunk is a unit of synchronization,** not of the document's structure. The server orders its commands, so no CRDT merge is needed.
- **A mention and a relation are two links,** also when they are stated in one step: the relations of a pair stay in one place, however many spans mention one from the other. An inverse is derived and never stored, so a relation and its inverse cannot disagree.
- **A referent without a label is named by its body.** The name is written to the referent by the system, so lists show it without reading bodies.
- **An annotation shows on what is left between its ends,** which the link keeps when they are removed, so that taking the removal back, by an undo or from a diff, brings the whole of it back with nothing to repair.
- **Text typed at an edge of an annotation is not in it,** also where the edge itself was removed, so that an annotation does not grow over what is written on after it. The client places the text among the removed characters, as the text chunk does not know its annotations.
- **What a link points at may be missing.** It is not checked, and shows as plain text.

### Rules Across Aggregates

A rule that must hold at every moment lives inside one aggregate. Any other is kept in the first of these ways that will do:

1. **Tolerated:** the state in between is valid, or is noticed as it is read, such as a link to a missing referent.
2. **Checked as a best effort:** the command side reads the other aggregate before it handles the command, which may change before the events are stored.
3. **A process manager:** a pure function answers each event with the next commands. A step that could lose something comes last: a move places the text or the block in the target before it takes it out of the source.
4. **An aggregate for the rule,** when a rule over many items must always hold, such as unique names.

## Command Side

A command is validated, authorized, checked and handled, in that order, and its events are stored together with what makes a repeated command take effect once.

- **Nothing a sender writes is trusted.** The server sets the actor from the connection, and validation refuses what the types do not name, since payloads are stored as they are. Every ID a client sends is a UUID, and IDs that the system derives have another form, so no client can claim one.
- **A command is answered after its effects were sent once,** so the sender's next command finds what this one led to, such as the assignment of what it created.
- **Effects are commands of the system,** allowed because the command that started them was checked. The steps of processes and derived names are open to the system alone, so no client can take the place of one.
- **Commands do not name a revision** unless they ask to, as text commands refer to characters and stay valid when others are accepted first.
- **Each entity defines, beside itself, the commands that take each of its events back,** and not events, so that what takes one back is authorized, checked and handled against the present as anything else. An event tells what happened where a command only asked for it. A command that sets a value back is refused once the value is another than it set.
- **An event tells which flow its command takes back,** as the client says, so that the operations of a user can be drawn as a tree. Nothing is decided by it.
- **A section goes and comes back by a process that answers the events of its embed,** as a client may not have been told yet that it is gone when it asks for it back.

## Query Side

It builds copies of the streams from the events it is sent, and answers every read of the present from them, so a read may lag a command.

- **Events arrive at least once and in order.** The query side skips what it holds, and refuses a gap by naming what it expects, from which the outbox goes on.
- **Discovery queries give the IDs that no stream leads to,** such as the links on a text chunk. A client subscribes to each ID it is given, and each is permitted on its own.
- **A history is made of the events as it is asked for,** and nothing is kept for it. It is of a body, whose streams have no common revision, so its entries are ordered by the time that the server gave the events.
- **An open history grows on the client,** by the rule by which the server joins events into entries, as the events of a body that is shown reach the client anyway. It is read again only when some did not, such as when the state of a text came in place of its events.
- **An entry joins neighbors in time alone,** so that entries do not overlap, and the body before and after each is well defined. An event of the system belongs to the change before it, as that led to it.
- **A text chunk is in the history of a body only for the time that it was in it,** so that what was written elsewhere, before it came or after it went, is told by the body that it was in then.
- **A past body is named by a time,** for the same want of a common revision, and each stream is folded up to it from its start, as only the latest state is kept.
- **Who may read a body may read its history,** each text chunk and each annotation deciding on its own. What was removed already reaches them with the pieces.
- **Who may read is decided again whenever a grant or an assignment changes,** not only on subscribing: a reader who lost access is told to forget the stream, and one who regained it is sent it again.

## Access Control

Every ID has an assignment, which names the access that decides it. The policy decides by the strongest role that the actor holds on that access, by their own grant or by a group's, and never reads the state of an aggregate.

```text
Application     commands, effects            reads
                     │                         │
Authorization   policy ──▶ assignment ──▶ access ◀── canRead
                     │
                     ▼ granted, or left to the domain
Domain          check, handle
```

- **An ID copies the assignment of what it follows** as it is created: a text chunk its document, a document its referent, a referent its parent, a link its source. No decision walks up a tree.
- **Another access replaces the one that is named,** and decides the ID alone, whether it grants more or less. The IDs that follow are reassigned one at a time, and stop at one that was given an access of its own.
- **A change of roles takes effect on commands at once, and on reads as it reaches the query side.**
- **What a commenter may do to their own comments is a rule of the domain,** as only the aggregates tell whose a comment is. The policy leaves such a command to it.
- **A role that writing needs is an attribute of the assignment:** more for a memo, which is a text of its own, than for the details of a topic.

## Client

A client session holds a replica of each stream it shows. A replica is layers: what the server confirmed, then the client's pending commands, then its rejected ones.

- **Commands build on the pending state, and the screen shows the rejected ones too,** so a refused edit stays visible in its place until it is sent again or discarded.
- **Only what is shown is read.** A component retains the streams it shows; a released one stays subscribed for a grace period, and is kept after that to be shown at once, marked as cache, when it is opened again.
- **What arrives is told once a frame, and what the user does at once,** so that a burst from an AI agent costs few redraws and typing never waits. A failure is told anew when a retry fails, even within one frame.
- **What shows a part of a session follows that part alone,** by having read it, so that a change costs what shows it and not everything on the screen.
- **The commands of one operation are a flow,** which is sent again or discarded as a whole.
- **A text just added is held until the focus first leaves it,** so that the history gets one flow with the place it was left at, and none of those it passed through. Anything else that the user does sends it first, as the first characters in it do, so that commands arrive in the order they build on each other.
- **An undo is a flow of ordinary commands,** whether or not the server has answered the operation, so there is one way for all and every undo leaves its trace. A redo takes the undo back.
- **What can still be taken back is told by the prediction,** by the rules of the aggregates, for an undo as for what the history offers. An operation of which nothing can be, such as a rejected one, is passed over for the one before it.
- **An undo is planned, then applied,** and applying plans again from the present, up to the same operation rather than for the same count, as one more would be taken back in place of one that is passed over by then.
- **A referent made by an operation is deleted by its undo only while untouched,** as far as the client knows, so that nobody loses what was written in it since.
- **The undo stacks outlive a reload of the page, and not the tab.** They hold the reverting commands, so nothing of the past is read, and no text that was typed.
- **A client finds what it missed by itself:** events carry revisions, and a gap has it read the stream again.
- **Failures are told twice,** in the place they concern and in a toast, with the means to try again or to dismiss them. This holds for rejected operations and for reads that keep failing alike, and what the client holds stays shown and queued meanwhile. A history and a past body, which nothing else waits for, tell it in their place alone.

## Web

The build of `@/web` is a static shell that chooses its page in the browser: the notebook, and in development the prototype, whose panes are clients side by side.

- **Typing becomes a command only when it is committed,** on a pause, on blur or as the caret moves, and never during IME composition. The browser edits freely until then, and changes from elsewhere wait.
- **What only shows a status is in the text but not part of it,** so an edit can be shown where it is without being edited or read as text.
- **There is one undo stack for each outermost body, by where the user did it** and not by what it changed: an annotation made in a memo belongs to the memo, and what was written in the details of a topic does not, as memos share topics. The caret goes to what changed.
- **An undo is confirmed before it is applied,** as it may change what is out of view, and several are looked at and applied as one. The body gives way to what it would be, with the differences marked as in the history and its sections open, as all that would change is to be seen. Nothing is typed while it is open, as the text that would take it is not the one that shows.
- **An interim change is marked where it is, by a color of its own alone,** while the bar above tells in words that there is any. It needs no consent, as what others do can only have less taken back. Nobody is named, as a rejected command of the user's own comes in by the same way.
- **An outermost body shows one thing at a time:** an open plan, an entry of the history beside the present or in its place, or the present. All but the last have a bar above it that stays in view.
- **Annotating and removing an annotation change links, not text,** so they are offered while the text is only read.
- **A past body takes the place of the body whose history it is chosen from,** and nothing around it changes. A section in it is masked, as its changes are not in that history and its text would seem to be what an entry led to, until its own history is put in the list too. Every body whose history is there shows as of the time of the entry chosen, but only the one that the entry is of has its changes marked. What a tooltip in it tells of a referent is that of the present.
- **A comparison shows a past body beside the present instead, and scrolls as one,** with the past on the left and the present, which can be edited as ever, on the right. Space is added above whichever of two blocks or lines is higher up, so that what is level stays level wherever one looks, which two columns that follow each other would not give. A line here goes up to a line break, and is the same as another when they share a character. The marks tell the two columns apart, not what the entry changed.
- **The space of a comparison is no element,** but a margin or a box that CSS generates, as the caret and the reading of an edited text would meet an element.
- **A diff compares characters by their IDs,** and shows what was removed where its placement still has it, so it tells what was done, and no algorithm guesses it from two texts. The client makes it of the bodies it has read.
- **All in a section that came or went is marked with it,** though its own history has no such change, as it is all that comes into or leaves the body around.
- **What a diff shows as removed is restored as itself,** not as a copy, so its annotations show again and the history goes on telling of the same characters. Restoring is an edit of the present like any other: it is offered at the removal, takes back nothing else that the entry changed, and only while what was removed is still gone and has a place in the present.
- **Being read-only is a context,** which a part inside may replace by its own: the means of editing are not drawn, rather than disabled.
- **A body is laid out while it is edited as while it is read.** The toolbars of the block in focus float above and below it, where the place of each tells whether it adds before or after, and no body ends with buttons of its own, as those of nested sections would pile up. Only a body without a block has some, as nothing in it can have the focus.
- **The toolbars above and below a block are one popover,** so that Ctrl+. goes out by one level at a time, and the up and down arrow keys switch between them.
- **The toolbars of a block are faint until used,** as they are over the text, and solid from the moment that Ctrl goes down, which is how the keys lead into them.
- **Ctrl+Enter adds a text without asking for a kind,** which would have to be known before the key, so an empty text can go in and out of sections afterwards, one step at a time by way of a new section beside each. A section does not start with a section, so that no level is skipped. In an empty text it does nothing, so that empty texts do not pile up and only the arrow keys change the level. The line that marks the place from the moment that Ctrl goes down branches off the rail of the section that the text goes into, as the text of every level starts at the same edge.
- **A block moves by dragging, by buttons, and by cutting and pasting it,** all to the same places and by the same steps, as a drag reaches neither far nor by the keyboard. A heading stays, as it names its body.
- **What is cut is marked in the clipboard and stays until it is pasted,** so that nothing is lost when it never is, and something copied later is pasted in its place. Nothing hooks copying, as no block is in two places.
- **Where sections end or start at one height, the edge and the gutter tell which place is meant:** beside the text, the nearer edge of the block under the pointer; in the gutter, the rail that the pointer is on, beside whose section it goes. Where the grips of texts are, a block stays at its level, so that it can be dragged straight up or down.
- **What is dragged stays in its place, faint, and a slot opens where it would go,** with only its first words at the pointer, as a section may be longer than the page. The slot of a section has a rail of its own, as that alone tells how deep the section would be. The pointer is in the slot as it opens, which keeps the place from changing back.
- **A button shows an icon where one tells what it does,** with its name as the tooltip. It shows text where an icon would mislead, as one for going back to the present would pass for restoring a past body, or where two choices would look alike.
- **Only the toolbar on a selection has inverted colors.** Every other popover has the colors of the page, those on a rejected edit and on what a diff shows as removed included. The thinking is in the [design notes](DesignNotes.md#how-much-a-popover-may-stand-out).
- **Ctrl+. leads into the popovers, and Escape or Tab past their end back to the caret,** since they open beside the text while the focus stays in it, but are at the end of the page. Escape leaves the popover open there, as closing the toolbar of a selection clears the selection.
- **Ctrl+. goes from the inside out:** the toolbar of a selection or the tooltip at the caret, the toolbars of the text, those of its section, then those of the sections around it, and from the last back to the caret. Only the toolbars of the nearest section show, and those right before and after the ones that have the focus, as each level would cover more of the page. The toolbar of a selection gives way likewise, faint from the toolbars of the text on and hidden after them, as it covers them. They end at the rail of their section, so that they are apart from those of a text that the section starts with.
- **The tooltip at the caret opens only while Ctrl is down, or by Ctrl+.,** since one that followed the caret would cover the text being written.
- **A text that is only read is a stop of Tab as one that is edited is, and the left and right arrow keys choose an annotation in it,** as it has no caret. Stops at the annotations themselves would jump far in a text with few.
- **What the keys do is found by asking the page.** An event of our own takes the way of each key from where the focus is, and the bindings on it tell their guides, so that nesting and `stopPropagation` decide what is told as they decide what is done. A binding acts and tells under one condition. A handler that stops a key without being such a binding is not seen, as only a real key would find it, and would have it act.
- **The list of guides always shows, at a place of its own,** while the key hints show only as Ctrl is held by itself, since beside the text they would be too noisy all the time. That of an open plan shows as long as it is open, at what going one operation further would change.
- **The rails tell which sections the focus is in,** the nearest by its own color. Each is left of the one around it, so that the outermost line up beside the text. What a diff tells of a text is drawn on the rail of its section, as a rail further left would pass for a section in it. A rail is selected by a press but is no stop of Tab, as Ctrl+. leads to what it offers.
- **What a tooltip or a panel needs is read while it is open.** What the client kept shows at once, and is marked while it is refreshed.
- **The map is laid out in a worker, and drawn over several frames,** as both grow beyond what the page can do without a stutter. It keeps the last layout until the next is made.
- **The parts in `ui` that know nothing of the project** carry no style but placement, and are composed through `as`.
- **A look that several elements share is a component named `Style…`,** which adds its classes and nothing else, and is composed through `as` like behavior. It goes first there, so that its classes win over those of the parts after it and lose to the caller's.

## Deployment

One Worker serves the web and the server from one origin, `/` and `/api`, and each ID has three Durable Objects (DO) of its own, beside one for each connection and one for each user. Data goes one way through them: an Aggregate DO decides a command, its events go on to the Projection DO, which answers reads, and from there through the Fanout DO to the browsers that subscribe.

```mermaid
flowchart LR
  browser["Browser<br/>@/web"]
  worker["Worker, one origin<br/>the built web, /api"]
  user[("User DO<br/>sessions")]
  subgraph command["Command side"]
    aggregate[("Aggregate DO<br/>events, snapshots")]
  end
  subgraph query["Query side"]
    projection[("Projection DO<br/>states, references")]
    fanout[("Fanout DO<br/>subscriptions")]
    realtime["Realtime DO<br/>the socket only"]
  end

  browser -->|"/, /api"| worker
  worker -->|session| user
  worker -->|command| aggregate
  worker -->|read| projection
  worker -->|subscribe| fanout
  aggregate ==>|events| projection
  projection -.->|events| fanout
  fanout -.->|push| realtime
  realtime -.->|WebSocket| browser
```
The arrows are those of the [data flow](#data-flow). Each DO but the Realtime DO stores what its box names in its own SQLite; the events of the Aggregate DOs are the source of truth, from which the states and references are built.

### Between Durable Objects

Another ID has DOs of the same kinds, so what is sent there goes through that ID's own flow.

| From | To | What | Delivery |
| --- | --- | --- | --- |
| Aggregate DO | Aggregate DOs of other IDs | Effects: assignments, the steps of processes, derived names | Until accepted |
| Aggregate DO | Aggregate DOs of other IDs | What a decision reads, such as an `Access` | Answered |
| Projection DO | Projection DOs of the IDs it refers to | References | Until accepted |
| Projection DO | Projection DO of the `Access` | The grants, to decide who may read | Answered |
| Projection DO | Aggregate DO | The events again, to rebuild a state of another version, or for a history; a state at a time, for a past body | Answered |
| Projection DO | Projection DOs of the text chunks of a document and of the links on them | Which links a text chunk ever had; their events, for a history, and their states at a time, for a past body | Answered |
| Fanout DO | Projection DOs of its ID and of the `Access` | That it watches them | Answered |
| Projection DO | Fanout DOs that watch it | A change of the assignment or the grants | Until accepted |
| Realtime DO | User DO | A socket opened or closed | Answered |
| User DO | Realtime DO | The end of a session | Answered |
| Worker | Google, GitHub | Who signs in | Answered |

- **The stored events are the outbox.** Each consumer has a lane, its place in them, so one that fails holds back only itself, and is tried again from an alarm. An effect that is refused, rather than failed, is logged and passed over.
- **A process manager runs in the DO whose event starts it,** and keeps no state: one interrupted runs again from the start under the same idempotency keys.
- **References are kept by the ID referred to,** so a discovery query asks one DO. The answer is not filtered by what the reader may read, and reveals that an ID refers to another, and nothing of what that ID holds.
- **The Fanout DO is apart from the Projection DO,** so the fan-out of a popular stream does not hold up its reads. It keeps whether each subscriber may read, so a push asks nobody.
- **Subscribing comes before reading,** so every later event is pushed or shows as a gap. The loss of the last push shows only with the next event, or as the client connects again.
- **Kept states carry a version,** and one of another version is built again from the events, so no migration is needed.

### Sessions

A user is signed in by a session, in an `HttpOnly` cookie of which the User DO keeps a hash. Every request asks that DO, so a session ended from another browser ends at once, with its connections.

- **Signing in** is by the authorization code flow with PKCE, with Google by OpenID Connect and with GitHub by its API. What the answer is checked by is in a cookie of the browser that began, and the server keeps nothing of it.
- **A user's ID is a hash of the provider and of its ID for the user,** so events and grants tell neither. The email address is not asked for.
- **Requests from pages of other origins are refused,** and so are those that expect another user than the cookie's, as after signing in as someone else in another tab.
- **Only a development build** takes a user by name and guests by a token, as the panes of the prototype are several users in one browser.

## Development

The commands are in the [Readme](../Readme.md).

- **Tests run where the code does:** those of `@/worker` on workerd, the others on Node.js, and the browser tests on servers of their own, several at once, since a local worker does little at once.
- **A story is beside the component it shows,** and `packages/_storybook` draws, type-checks and tests it, so that no other package installs Storybook.
- **Every event store meets one set of specs** (`describeEventStore`), so a new adapter is held to the same contract.
- **Typia writes the validators at build time** from the types of the commands, so that the types stay their only source. Its first run builds a native plugin, which takes a minute or more.
- **pnpm is pinned to 10.32.1,** as later 10.x versions reject `@/<name>` as a dependency name.
