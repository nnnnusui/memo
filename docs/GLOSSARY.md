# Glossary

The terms of this project, in the domain, in event sourcing, in access control and in the web prototype. Two current names collide with others and are to be renamed: the domain's `Entity`, which reads like `DomainEntity`, becomes Referent, and the web client's `Workspace`, which would collide with the workspace of access control, becomes Client session.

| Status | Meaning |
| --- | --- |
| Current | In use in the code and the documents |
| Renamed | Decided, not yet applied to the code; the code still uses the name in the last column |
| Provisional | To be implemented as described, and revisited later |
| Proposed | Not decided yet |

## Text

| Term | Status | Meaning | In code |
| --- | --- | --- | --- |
| Document | Current | A title and the order of its sections | `Document` aggregate |
| Section | Current | The unit that orders text edits: the placement of its text | `Section` aggregate |
| Piece | Current | A run of text written by one commit; never changes. Not an aggregate | `Piece` |
| Character reference | Current | One character, as piece ID plus code point offset | `CharRef` |
| Span | Current | Characters `start` (inclusive) to `end` (exclusive) of one piece | `Span` |
| Placement | Current | The ordered spans of a section, each visible, removed, or moved out | `Placement`, `PlacementEntry` |
| Tombstone | Current | A removed or moved-out entry kept in placement, so every character can still be found | `EntryState` `removed`, `movedOut` |
| Cross-section move | Current | A move of text between sections, coordinated by a process manager | `CrossSectionMove` |

## Referents and Links

| Term | Status | Meaning | In code |
| --- | --- | --- | --- |
| Referent | Renamed, from Entity | Anything with an ID that a link can point at, whatever it is: its kind says what it is | `Entity` aggregate, `EntityId`, `EntityState` |
| Kind (of a referent) | Current | Free text that says what a referent is. The kinds that change behavior are defined as constants; any other text is allowed | `EntityState.kind` |
| Topic | Renamed, from the kind `term` | A referent of kind `topic`: a term or a concept, the kind a new referent registered from a selected span has | `"term"` |
| Comment | Renamed, from Memo | A referent of kind `comment`, labeled with the span it annotates, with its text in its details; the one kind a commenter may create | `memoKind`, `"memo"` |
| Alias | Current | Another name of a referent, with its own ID so a link can name the alias a text uses | `AliasId`, `EntityState.aliases` |
| Details | Current | The document that describes a referent, linked from it by `describedBy` and created with it | `describedBy`, `Concepts.details` |
| Summary | Current | The first characters of a referent's details, shown in a tooltip | `Concepts.summarize` |
| Link | Current | A typed link from a source to a target, each a text span, a referent or a document: the one structure for annotations, marks, tags and relations | `Link` aggregate, `LinkEnd` |
| Link kind | Current | Free text that says what a link means, such as `refersTo`, `describedBy`, `tag`, `sameAs` | `LinkState.kind` |
| Annotation | Current | A link from a text span to a referent (`refersTo`) | `Annotate` |
| Mention | Current | An annotation seen from its referent: where the referent is referred to | `Concepts.mentions` |
| Relation | Current | A link between two referents | `Concepts.related` |
| Candidate | Current | A referent other than a comment that a selected span may refer to, by label and alias | `Concepts.candidates` |

`Concept` and `Concepts` in the web prototype name the same thing as Entity; whether they follow its rename is open.

## Event Sourcing

| Term | Status | Meaning | In code |
| --- | --- | --- | --- |
| Aggregate | Current | The unit of ordering and consistency: handles commands and applies events of one stream | `AnyAggregate` |
| Domain entity | Current | The definition of an aggregate, built from one part per state such as `absent` and `present`; a term of the event sourcing core, unrelated to referents | `DomainEntity` |
| Command | Current | A request to an aggregate, with an ID the client fixes | `DomainCommand`, `Command.create` |
| Event | Current | A fact an aggregate accepted, with `causationId` and `correlationId` | `DomainEvent`, `StoredEvent` |
| Stream | Current | The events of one aggregate, named `{kind}:{id}` | `streamOf` |
| Target | Current | The kind and ID of the aggregate a command is sent to | `Target` |
| Command bus | Current | Loads an aggregate, handles a command, and appends its events | `CommandBus` |
| Event store | Current | Appends events with an expected version, and reads a stream | `EventStore` |
| Process manager | Current | A pure `react(state, event)` that returns the next commands of a process across aggregates | `ProcessManager` |
| Process runner | Current | Feeds stored events to a process manager and sends its commands | `ProcessRunner` |
| Replica | Current | A client's state of one stream: confirmed state plus pending commands | `Replica` |
| Prediction | Current | Showing a command's result at once by handling it on the client | `Replica.submit` |
| Draft | Current | Text being typed, not yet a command | `EditableText` |
| Commit (a draft) | Current | Turning a draft into commands, on idle, on blur, when the caret moves, never during IME composition | `EditableText` |

## Access Control

| Term | Status | Meaning |
| --- | --- | --- |
| Actor | Proposed | Who sends a command, set by the server from the authenticated connection and recorded in the metadata of its events |
| Workspace | Provisional | The root scope: the referents and documents of a group of people. Implemented as described, then revisited once referents show who created them and can be tagged |
| Scope | Proposed | Something roles are granted on: a workspace or a document for now, any ID later |
| Scope tree | Proposed | Which scope an ID belongs to: a section to its document, a document or a referent to its workspace, a link to the scope of its source. A read model built from events. Pieces have no scope of their own: they belong to the sections they are placed in |
| Role | Proposed | What an actor may do in a scope, each including the ones before it: viewer, commenter, annotator, editor, owner. An actor's role for an ID is the strongest one granted on the ID's ancestors |
| Viewer | Proposed | Reads |
| Commenter | Proposed | An annotator limited to the kind `comment`: creates comments and their annotations, and changes or removes their own |
| Annotator | Proposed | Creates and changes annotations and referents of any kind, with their details, which others see |
| Editor | Proposed | Edits the text of documents |
| Owner | Proposed | Grants and revokes roles |
| Grant | Proposed | A role given to an actor on a scope, held by the scope's access aggregate |
| Policy | Proposed | The check the command bus runs before handling a command: whether the actor's role allows it on the target |

## Web Prototype

| Term | Status | Meaning | In code |
| --- | --- | --- | --- |
| Client session | Renamed, from Workspace | One client of the server: a replica per stream, the piece text it has seen, and its connection | `Workspace`, `connectWorkspace` |
| Local server | Current | The command bus, store and process runner running in the page | `LocalServer` |
| Editable text | Current | A section's text, edited in place with its annotations shown | `EditableText` |
| Run | Current | Characters of the shown text covered by the same marks | `Run` in `EditableText` |
| Text mark | Current | A link from a span of the shown text, by the indices of its ends | `TextMark` |
| Bubble menu | Current | A toolbar of actions floating at the top right of selected text | `BubbleMenu` |
| Annotate panel | Current | The choices for annotating a selection: an existing topic, a new one, or a comment | `AnnotatePanel` |
| Detail view | Current | A referent's label, aliases, details, mentions and relations | `ConceptDetail` |

## Open

- Whether `Concepts` and `ConceptDetail` in the web prototype follow the rename (`Referents`, `ReferentDetail`), or keep Concept as the word of the user interface.
- Whether the user interface says コメント for comments, as the kind does, or keeps メモ.
