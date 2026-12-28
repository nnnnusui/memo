# Glossary

The terms of this project, in the domain, in event sourcing, in access control and in the web prototype. Each term is listed with its name in the code and, where the user interface shows it, its text on screen.

## Text

| Term | Meaning | In code |
| --- | --- | --- |
| Document | The body of a referent: the order of its blocks | `Document` aggregate |
| Block | One item of a document, with its own ID: a text block, a text chunk with an optional style, or an embed of a referent shown in place | `Block`, `BlockId` |
| Text chunk | The unit that orders text edits: the placement of its text | `TextChunk` aggregate |
| Line style | | The kind of one line of a text chunk, such as a list item or a quote, held by the line break that ends it and shown as a mark at its start | `TextChunkState.lineStyles`, `LineMarks` |
| Style | | What says how a block or a line is shown: one of the system's, `heading`, `list` and `quote`, or a referent of the user's | `StyleRef`, `SystemStyle` |
| Piece | A run of text written by one commit; never changes. Not an aggregate | `Piece` |
| Character reference | One character, as piece ID plus code point offset | `CharRef` |
| Span | Characters `start` (inclusive) to `end` (exclusive) of one piece | `Span` |
| Placement | The ordered spans of a text chunk, each visible, removed, or moved out | `Placement`, `PlacementEntry` |
| Tombstone | A removed or moved-out entry kept in placement, so every character can still be found | `EntryState` `removed`, `movedOut` |
| Cross-chunk move | A move of text between text chunks, coordinated by a process manager | `CrossChunkMove` |

## Referents and Links

| Term | On screen | Meaning | In code |
| --- | --- | --- | --- |
| Referent | 参照先 | Anything with an ID that a link can point at, whatever it is: its kind says what it is | `Referent` aggregate, `ReferentId`, `ReferentState` |
| Kind (of a referent) | | What a referent is, of a closed set the system behaves on: `topic`, `comment`, `memo` or `section`. Each has a state of its own, with the parent it may have and the commands it takes | `ReferentKind`, `ReferentState` |
| Topic | トピック | A referent of kind `topic`, such as a term or a subject: the kind of a new referent registered from a selected span | `TopicState` |
| Comment | コメント | A referent of kind `comment`, labeled with the span it annotates, with its text in its details | `CommentState` |
| Memo | メモ | A referent of kind `memo`, a page of its workspace: its details are its text, which editors write, so it is named by its heading, when its first block is made one, else by its first line. The subject of the spans in its text, but states no relation | `MemoState`, `Annotate.newMemo` |
| Section | セクション | A referent of kind `section`, a part of a document, without a heading until its first block is made one: its details are its body, embedded in the document it belongs to, whose access and writing role it takes; removing that embed deletes it | `SectionState`, `Annotate.newSection`, `SectionRemoval` |
| Label | 名前 | A referent's name, optional: without one, a referent is shown by its derived name, else by what its kind is called, such as 無題のメモ | `ReferentState.label`, `Referents.nameOf` |
| Derived name | | The name the system writes from a referent's body, the first line of its heading or of its first text block, whenever an edit changes it | `ReferentState.derivedName`, `startNameDerivation`, `NameIndex` |
| Promotion | 昇格 | Turning a comment into a topic of its workspace, which goes one way, or marking a topic as a relation, which is taken off again once no link uses it | `Referent.promote`, `Referent.markAsRelation`, `Referent.unmarkAsRelation` |
| Relation (vocabulary) | 関係 | A topic marked as a relation, such as 父親 or 分野, that labels the links stating it. Being a topic, it is a candidate for a span too | `ReferentState.asRelation`, `isRelation` |
| Alias | | Another name of a referent, with its own ID so a link can name the alias a text uses | `AliasId`, `ReferentState.aliases` |
| Details | 詳細 | The document that describes a referent, whose ID is the referent's with its UUID version digit made 8, created with it | `Details.of`, `Details.referentOf` |
| Summary | | The first characters of a referent's details, shown in a tooltip | `Referents.summarize` |
| Link | | A typed link from a source to a target, each a text span or a referent: the one structure for annotations, marks, tags and relations. A text span names the text chunk it was selected in, and where it is now is found from there by the moved-out tombstones of its start | `Link` aggregate, `LinkEnd`, `Placement.trail` |
| Link kind | | What a link means to the system, of a closed set: `refersTo`, `relation`, `inverseOf` or `subRelationOf`. What a user means by a link is the relation it states | `LinkState.kind`, `LinkKind` |
| Relation label | 関係 | The relation a `relation` link states, by the ID of a relation referent, apart from its kind so a user's vocabulary cannot break the system's meanings. No other kind of link has one | `LinkState.relation`, `Link.relabel` |
| Subject | 主語 | The referent a link starts from: its source referent, or for a span, the referent whose details hold it, which a relation stated while annotating the span is from. A span in a comment has none, and no relation is stated from a span in a memo | `RelationGraph.subjectOf` |
| Inverse | 逆関係 | The relation an `inverseOf` link pairs a relation with, both ways; a symmetric relation is its own inverse. Found through broader relations when a relation has none of its own | `inverseOf`, `RelationGraph.inverse` |
| Sub-relation | 上位関係 | A relation that a `subRelationOf` link makes narrower than another, such as 父親 of 親; a map drawn over a relation includes its sub-relations | `subRelationOf`, `RelationGraph.subRelations` |
| Relation edge | | An edge of the relation graph: "the relation of the subject is the object", stated by a `relation` link or derived as the inverse of a stated one, a derived edge with no inverse found showing as 未定; or a mention, an annotation between two referents no stated edge links | `RelationEdge` |
| Annotation | 注釈 | A link from a text span to a referent (`refersTo`) | `Annotate` |
| Mention | 言及されている箇所 | An annotation seen from its referent: where the referent is referred to | `Referents.isMention`, `Referents.mentionText` |
| Related referent | 関連する参照先 | A referent linked with another by a link that states no relation | `Referents.related` |
| Candidate | | A referent other than a comment, a memo or a section, by default, that a selected span may refer to, by label and alias | `Referents.candidates` |

## Event Sourcing

| Term | Meaning | In code |
| --- | --- | --- |
| Aggregate | The unit of ordering and consistency: handles commands and applies events of one stream | `AnyAggregate` |
| Domain entity | The definition of an aggregate, built from one part per state such as `absent` and `present`; a term of the event sourcing core, unrelated to referents | `DomainEntity` |
| Command | A request to an aggregate, with a UUID its sender generates, which identifies the command | `DomainCommand`, `Command.create` |
| Idempotency key | What asks for a command to take effect once: a command with a key its actor already used on the stream is answered with the events it led to | `metadata.idempotencyKey` |
| Event | A fact an aggregate accepted, with an ID only the server makes, and `causationId`, the ID of the command it came from, and `correlationId` | `DomainEvent`, `StoredEvent` |
| Stream | The events of one aggregate, named `{kind}:{id}` | `streamOf` |
| Revision | How many events a stream holds: an event's place in its stream, counted from 1, and the state of an aggregate after it, 0 before the first. A command that names one is handled only at that revision | `StoredEvent.revision`, `metadata.expectedRevision` |
| Facts (of a stream) | What every stream tells of itself apart from its aggregate's state: its revision, who created it and when, and who changed it last and when, from the metadata of its first and last events | `StreamFacts`, `Facts` |
| Target | The kind and ID of the aggregate a command is sent to | `Target` |
| Command bus | Loads an aggregate, handles a command, and appends its events | `CommandBus` |
| Check | A rule of an aggregate that reads other aggregates, which the command bus runs before `handle` and after authorization | `AnyAggregate.check`, `Checks` |
| Command side | The part of the server that decides commands and stores their events; it answers no read | `startCommandSide` |
| Query side | The part of the server that answers reads, from copies it builds of the events it is sent; it never reads the store of the command side | `createQuerySide`, `StreamCopies` |
| Outbox | Sends the stored events to an event sink in order, each at least once | `startOutbox`, `EventSink` |
| Aggregate DO | The Durable Object that decides the commands to one ID and stores their events | `AggregateDO` |
| Projection DO | The Durable Object that answers the reads of one ID, from the states it builds of the events it is sent | `ProjectionDO` |
| Fanout DO | The Durable Object that keeps who subscribes to the topics of one ID, and passes on to them what its Projection DO publishes | `FanoutDO` |
| Realtime DO | The Durable Object that holds the WebSocket of one connection | `RealtimeDO` |
| Topic (of a subscription) | What a client subscribes to and reads over the network: a stream, or the answer of a discovery query about an ID | `Topic`, `topicOf` |
| Lane | One consumer's place in the stored events of an Aggregate DO, from which they are sent on until it takes them | `Lane`, `createLaneRunner` |
| Snapshot | The state of a stream at a revision, kept so that a load applies only the events after it | `createStateTable`, `stateVersion` |
| Event store | Appends events with an expected revision, and reads a stream | `EventStore` |
| Process manager | A pure `react(state, event)` that returns the next commands of a process across aggregates | `ProcessManager` |
| Process runner | Feeds stored events to a process manager and sends its commands | `ProcessRunner` |
| Replica | A client's state of one stream: confirmed state with pending and rejected commands | `Replica` |
| Layer | One state of a replica: the confirmed state, or the state after one of its pending or rejected commands | `Layer`, `Replica.layers` |
| View, read (of a stream) | Its state through the confirmed and pending layers, which commands are predicted on; through every layer, rejected ones included, only to show | `ClientSession.view`, `ClientSession.read` |
| Origin | Where a read state, or a part of it, comes from: `fresh` (caught up with the server since subscribing), `cache` (held without that), or a `pending` or `rejected` command | `Origin`, `Layers.originOf`, `Layers.partsOf` |
| Caught up | A subscription the server has made its first delivery to, so the client has every event the query side held then; sent even with no events | `caughtUp` in `createSubscriptionHub` |
| Kept answer | The last answer of a query, kept after its watch stops and shown as `cache` when it is watched again, until the server answers anew | `ClientSession.answer`, `ClientSession.answerOrigin` |
| Local answer | The IDs of streams the client's own commands bring that answer a discovery query, added to the server's answer | `LocalAnswers` |
| Subscription | A connection's request for the events of a stream from a revision, delivered while the actor may read it | `Connection.subscribe`, `createSubscriptionHub` |
| Discovery query | A question whose answer is the IDs to read, such as the links on a text chunk; watched by a connection and answered again after every stored event | `DiscoveryQuery`, `Connection.watch` |
| Forget | The hub's message that the actor may no longer read a stream they were sent; the client drops what it holds of it | `forget` in `ServerMessage` |
| Prediction | Showing a command's result at once by handling it on the client | `Replica.submit` |
| Resend, discard (a rejection) | Submitting a rejected command again as a new command with the same payload, with the other rejected commands of its flow; dropping them | `ClientSession.resend`, `ClientSession.discard` |
| Flow | The commands of one operation, such as an annotation, submitted together under one correlation ID | `ClientSession.submitFlow` |
| Operation status | Where a command or a flow stands: pending while a command of it is on its way, rejected while one is, and done otherwise | `ClientSession.statusOf`, `OperationStatus` |
| Toast | A notice at the edge of the screen, such as of a rejected operation. The toasts show beside a notice icon with a badge of their count, which brings them out and puts them away; they are stacked, spread while focused, and put away once their shared period ends, until they are closed | `ToastProvider`, `useRejectionToasts` |
| Draft | Text being typed, not yet a command | `EditableText` |
| Commit (a draft) | Turning a draft into commands, on idle, on blur, when the caret moves, never during IME composition | `EditableText` |

## Access Control

The command bus asks the policy about each command before handling it. Every ID has an assignment, which names one access, a set of grants that many IDs share. The policy decides by the actor's role on that access, whatever the ID is in.

| Term | Meaning | In code |
| --- | --- | --- |
| Actor | Who sends a command: a user, set by the server from the connection; anonymous, a guest whose connection is not signed in, named by its guest ID; or the system, for the commands of a process manager. Recorded in the metadata of the command's events | `Actor` |
| User ID | What names a user in grants and events: a hash of the provider and of its ID for the user, in the form of a UUID | `userIdOf` |
| Session | A browser in which a user is signed in, until they sign out, there or from another, or do not use it for 30 days | `Session`, `UserDO` |
| Guest | An anonymous actor, named by the ID the server issued with a secret token; a client that presents the token again is the same guest | `Actor.anonymous`, `createGuestRegistry` |
| Workspace | A container: the referents and documents of a group of people | `Workspace` aggregate, `WorkspaceId` |
| Access | A set of grants by user and by group, shared by the IDs whose assignments name it, and belonging to one workspace: what a user calls a permission tag. A workspace is created with one of its own | `Access`, made by `createAccess`; `WorkspaceAccess` |
| Assignment | What decides one ID: the access it names, the ID it follows, its workspace, and the attributes the rules read, such as the role that writing in it needs | `Assignment`, made by `createAssignment`; `AssignmentAttributes` |
| Access effect | A command to an access or an assignment that the application sends as the system when an event creates, moves or reassigns an ID | `AssignmentChanges`, `effects` of `createCommandBus` |
| Parent | What a document or referent belongs to: for a document, the referent it is the details of, found by its ID; for a referent, a workspace, or for a comment or a section, the document it annotates or belongs to | `Details.referentOf`, `ReferentParent` |
| Follow | What an ID copies its assignment from as it is created, and is reassigned with while both name the same access: a text chunk its document, a document its referent, a referent its parent, a link the ID of its source. Pieces have no assignment | `follows`, `AssignmentIndex` |
| Creator | The actor of an ID's first event | `facts.created.actor` |
| Role | What an actor may do on the IDs an access decides, each including the ones before it: viewer, commenter, annotator, editor, owner | `Role`, a `RoleLadder` |
| Viewer | Reads | `"viewer"` |
| Commenter | An annotator limited to the kind `comment`: creates comments and their annotations, and changes or removes their own, with their details | `"commenter"` |
| Annotator | Creates and changes annotations and referents of any kind but memos, with their details | `"annotator"` |
| Editor | Edits the text of documents, and creates and writes memos | `"editor"` |
| Owner | Grants and revokes roles | `"owner"` |
| Grant | A role given to a user or a group by an access, which always keeps an owner | `Access` |
| Group | Who a role can be granted to besides a named user: everyone, readers who are not signed in included, or every signed-in user. Never an owner | `Group`: `"everyone"`, `"signedIn"` |
| Policy | The check the command bus runs before handling a command: whether the actor's role allows it on the target | `createPolicy`, on `createAuthorizer` |
| Rule | How one command of one target kind is decided, with a fallback for the other commands of the kind; a command without one is forbidden | `Rule`, `Rules` |
| Domain default | The authority of a command that access control passes on to the rule of its aggregate, which decides by its own state, such as who created a comment, and may refuse it as `notCreator` | `domainDefault`, `metadata.authority`, `Checks` |

## Web Prototype

| Term | Meaning | In code |
| --- | --- | --- |
| Client session | One client of the server, sending as the user named after it: a replica per stream, the piece text it has seen, and its connection | `ClientSession`, `connectClient` |
| Server | What a client session is connected to: `@/worker` over the network, or, in the specs, the local server | `Server`, `createWorkerServer` |
| Local server | The command side, its store and the query side running in one process | `LocalServer` |
| Retain | A component's claim on a stream it shows; the session subscribes while any claim is held | `ClientSession.retain`, `useAggregates` |
| Grace period | How long a released stream stays subscribed, so a view opened again is not read anew | `defaultGrace` |
| Editable text | A text chunk's text, edited in place with its annotations shown | `EditableText` |
| Run | Characters of the shown text covered by the same marks and of the same edit status | `Item` in `EditableText` |
| Failed read | What a client keeps failing to read, so that it shows something old or nothing, told in its place and in a toast until it is read or dismissed | `ClientSession.failedReads`, `ReadFailureNote` |
| Edit status | Whether the client's own edit of a text is pending or rejected, shown where it is in the text | `EditStatus` |
| Annotation status | Whether the client's own link from text is pending or rejected, shown on its mark | `MarkStatus`, `TextMark.status` |
| Status-only | What the text shows for an edit's status alone, such as a rejected write: not editable and not part of the text | `data-status-only` |
| Text mark | A link from a span of the shown text, by the indices of its ends | `TextMark` |
| Bubble menu | A toolbar of actions floating above selected text, centered on where it ends | `BubbleMenu` |
| Annotate panel | The choices for annotating a selection: an existing referent found by search from the selected text, a new topic, or a comment, and a relation to state from the span's subject to the referent | `AnnotatePanel`, `ReferentSearch` |
| Detail view | A referent's label, what it is, with the button to promote it, aliases, details, mentions, relations, the properties of a relation, and related referents | `ReferentDetail` |
| Body view | | A referent's body as the blocks of its document, headings sized by depth and embeds shown in place, with a toolbar floated over each block that adds a block after it, styles it or removes it while it is written | `BodyView` |
| Relation map | 関係性マップ | The relation edges of a workspace drawn as a graph, over chosen relations, around a referent, by forces or on the layers of a hierarchy; memos only when asked for | `RelationMap`, `RelationMapPanel` |
| Notebook | メモ帳 | The top page: the memos and topics of a workspace on the left, the opened memo in the middle, and a topic's detail view or the relation map on the right | `NotebookView`, `MemoEditor` |
| Prototype | prototype | The page at `#/prototype`: clients side by side over the same text chunk, each signing in and out, with the server's event log | `Prototype`, `ClientPane` |
| Side panel | 関係 | The relations of the referent in focus, one edge away, beside a pane's text, opened by an annotation that states a relation | `RelationSidePanel`, `RelationFocus` |
| Read-only mode | A pane, or a part of it, shown without the means of editing it (閲覧モード): the text is not editable, and the controls that change state are not drawn, or disabled where they stay. Each pane switches to it with a pen and a check, as its selection menu does, and a user who holds no role above viewer is always in it | `ReadOnly`, `useReadOnly`, `ButtonMutation`, `EditMode`, `EditToggle` |
| Edit scope | A part read by default and edited on its own, whatever the mode around it, such as the detail view of a referent or the relations of the pair in a tooltip | `EditMode`, `EditScope`, `Editable` |
| Access panel | The settings of the roles on the workspace and the document of a pane's text chunk | `AccessPanel` |
