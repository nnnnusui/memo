# Glossary

The terms of this project, in the domain, in event sourcing, in access control and in the web prototype. Each term is listed with its name in the code and, where the user interface shows it, its text on screen. Access control is designed but not implemented yet, so its terms have no code.

## Text

| Term | Meaning | In code |
| --- | --- | --- |
| Document | A title and the order of its sections | `Document` aggregate |
| Section | The unit that orders text edits: the placement of its text | `Section` aggregate |
| Piece | A run of text written by one commit; never changes. Not an aggregate | `Piece` |
| Character reference | One character, as piece ID plus code point offset | `CharRef` |
| Span | Characters `start` (inclusive) to `end` (exclusive) of one piece | `Span` |
| Placement | The ordered spans of a section, each visible, removed, or moved out | `Placement`, `PlacementEntry` |
| Tombstone | A removed or moved-out entry kept in placement, so every character can still be found | `EntryState` `removed`, `movedOut` |
| Cross-section move | A move of text between sections, coordinated by a process manager | `CrossSectionMove` |

## Referents and Links

| Term | On screen | Meaning | In code |
| --- | --- | --- | --- |
| Referent | 参照先 | Anything with an ID that a link can point at, whatever it is: its kind says what it is | `Referent` aggregate, `ReferentId`, `ReferentState` |
| Kind (of a referent) | | Free text that says what a referent is. The kinds that change behavior are constants; any other text is allowed | `ReferentState.kind` |
| Topic | トピック | A referent of kind `topic`, such as a term or a subject: the kind of a new referent registered from a selected span | `topicKind` |
| Comment | コメント | A referent of kind `comment`, labeled with the span it annotates, with its text in its details | `commentKind` |
| Alias | | Another name of a referent, with its own ID so a link can name the alias a text uses | `AliasId`, `ReferentState.aliases` |
| Details | 詳細 | The document that describes a referent, linked from it by `describedBy` and created with it | `describedBy`, `Referents.details` |
| Summary | | The first characters of a referent's details, shown in a tooltip | `Referents.summarize` |
| Link | | A typed link from a source to a target, each a text span, a referent or a document: the one structure for annotations, marks, tags and relations | `Link` aggregate, `LinkEnd` |
| Link kind | | Free text that says what a link means, such as `refersTo`, `describedBy`, `tag`, `sameAs` | `LinkState.kind` |
| Annotation | 注釈 | A link from a text span to a referent (`refersTo`) | `Annotate` |
| Mention | 言及されている箇所 | An annotation seen from its referent: where the referent is referred to | `Referents.mentions` |
| Relation | 関連する参照先 | A link between two referents | `Referents.related` |
| Candidate | | A referent other than a comment that a selected span may refer to, by label and alias | `Referents.candidates` |

## Event Sourcing

| Term | Meaning | In code |
| --- | --- | --- |
| Aggregate | The unit of ordering and consistency: handles commands and applies events of one stream | `AnyAggregate` |
| Domain entity | The definition of an aggregate, built from one part per state such as `absent` and `present`; a term of the event sourcing core, unrelated to referents | `DomainEntity` |
| Command | A request to an aggregate, with an ID the client fixes | `DomainCommand`, `Command.create` |
| Event | A fact an aggregate accepted, with `causationId` and `correlationId` | `DomainEvent`, `StoredEvent` |
| Stream | The events of one aggregate, named `{kind}:{id}` | `streamOf` |
| Target | The kind and ID of the aggregate a command is sent to | `Target` |
| Command bus | Loads an aggregate, handles a command, and appends its events | `CommandBus` |
| Event store | Appends events with an expected version, and reads a stream | `EventStore` |
| Process manager | A pure `react(state, event)` that returns the next commands of a process across aggregates | `ProcessManager` |
| Process runner | Feeds stored events to a process manager and sends its commands | `ProcessRunner` |
| Replica | A client's state of one stream: confirmed state plus pending commands | `Replica` |
| Prediction | Showing a command's result at once by handling it on the client | `Replica.submit` |
| Draft | Text being typed, not yet a command | `EditableText` |
| Commit (a draft) | Turning a draft into commands, on idle, on blur, when the caret moves, never during IME composition | `EditableText` |

## Access Control

The command bus checks each command against the actor's role before handling it. Roles are granted on scopes, and an actor's role for an ID is the strongest one granted on the ID's ancestors in the scope tree. The workspace is the root scope for now, to be revisited once referents record who created them and can be tagged.

| Term | Meaning |
| --- | --- |
| Actor | Who sends a command, set by the server from the authenticated connection and recorded in the metadata of its events |
| Workspace | The root scope: the referents and documents of a group of people |
| Scope | Something roles are granted on: a workspace or a document for now, any ID later |
| Scope tree | Which scope an ID belongs to: a section to its document, a document or a referent to its workspace, a link to the scope of its source. A read model built from events. Pieces have no scope of their own: they belong to the sections they are placed in |
| Role | What an actor may do in a scope, each including the ones before it: viewer, commenter, annotator, editor, owner |
| Viewer | Reads |
| Commenter | An annotator limited to the kind `comment`: creates comments and their annotations, and changes or removes their own |
| Annotator | Creates and changes annotations and referents of any kind, with their details, which others see |
| Editor | Edits the text of documents |
| Owner | Grants and revokes roles |
| Grant | A role given to an actor on a scope, held by the scope's access aggregate |
| Policy | The check the command bus runs before handling a command: whether the actor's role allows it on the target |

## Web Prototype

| Term | Meaning | In code |
| --- | --- | --- |
| Client session | One client of the server: a replica per stream, the piece text it has seen, and its connection | `ClientSession`, `connectClient` |
| Local server | The command bus, store and process runner running in the page | `LocalServer` |
| Editable text | A section's text, edited in place with its annotations shown | `EditableText` |
| Run | Characters of the shown text covered by the same marks | `Run` in `EditableText` |
| Text mark | A link from a span of the shown text, by the indices of its ends | `TextMark` |
| Bubble menu | A toolbar of actions floating at the top right of selected text | `BubbleMenu` |
| Annotate panel | The choices for annotating a selection: an existing referent, a new topic, or a comment | `AnnotatePanel` |
| Detail view | A referent's label, aliases, details, mentions and relations | `ReferentDetail` |
