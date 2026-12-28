# Requirements

A general-purpose text workspace where any range of text can carry extra structure as an ID link: to a term, a concept, a point in a timeline, a tag, or a style. Learning notes, blog posts and novels are three uses of the same data model of text, referents and links. All changes are event-sourced through a server, so clients stay in sync and can edit concurrently.

This document separates what is decided, what is proposed, and what is still open.

## Use Cases

| Use case | Needs |
| --- | --- |
| Learning notes | Annotations, related links and aliases on terms; relations between concepts; hierarchical tags |
| Blog | Public viewing and editing on the web; permissions; opening a long text in the middle and fetching the parts before and after it while scrolling |
| Novel | Notes on vocabulary and setting; viewing history and diffs; timeline, places and relations as states and transitions |

### Learning Notes: Annotating Text

A reader selects a span, such as 「Event Sourcing」, and links it to a referent; the referent's details are then shown as a tooltip or as a page, read by the referent's ID. A comment is the same flow with a new referent of kind `comment`.

| Use case | Flow | Commands |
| --- | --- | --- |
| Annotate with an existing referent | Select a span, choose 「注釈を付ける」, pick a referent from a search by label and alias, which starts from the span. When the span reads differently from the label, such as 「ES」, optionally add it as an alias | `Link.create` (`refersTo`, span → referent), optionally `Referent.addAlias` |
| Annotate with a new topic | Same start, then choose to register a new topic, labeled with the span | `Referent.create` (kind `topic`), `Link.create` |
| Write a memo | In the notebook, add a memo, write its text, whose first line names it unless its first block is made a heading, annotated like any other, and add sections to it; no relation is stated from a memo | `Referent.create` (kind `memo`) with its details, text commands, the document's block commands |
| Add a comment | Same start, then choose to write a comment | `Referent.create` (kind `comment`), `Link.create`, then the comment text in its details |
| Promote a referent | In the detail view, make a comment a topic of the workspace, or let a topic be used as a relation too, or no longer: a relation in use lists its uses in a dialog, to be removed first | `Referent.promote`, `Referent.markAsRelation`, `Referent.unmarkAsRelation` |
| Glance at a referent | Hover an annotated span: a tooltip shows the label, a summary and the referent's relations, those with the referent whose details hold the span first, to be changed, removed or added to there | `Link.create` of kind `relation`, `Link.relabel`, `Link.delete` |
| Read and edit a referent | Open the referent by its ID: label, aliases, details, where it is mentioned (backlinks), its relations, stated and derived, with a form to add one to a referent found by search, and related referents (links between referents). The details are edited in place like any text | Referent commands; text commands on the details; `Link.relabel` |
| State a relation | While annotating a span in the details of a referent, pick a relation, or name a new one: the side panel opens on that referent with the relation drawn, and its inverse as 未定 until one is defined there | `Referent.create` and `Referent.markAsRelation` when new, `Link.create` of kind `relation` unless stated already |
| Define a relation | On a relation, or for an inverse shown as 未定, pick or name its inverse, make it symmetric, or add a broader relation | `Link.create` (`inverseOf`, `subRelationOf`) |
| Draw a relation map | Choose the relations to draw, with their sub-relations, the referent to center on and how far, and the layout: 血縁 layered by 親 draws a family tree, every relation between people a chart of who knows whom, the relations of learning notes a map of concepts | none |

The client generates the IDs of new referents and links inside the commands, so the commands of one flow can be sent at once. If one of them fails, the link to a missing referent is rendered as plain text.

## Core Idea: Text, Referents and Links

Every piece of structure is a link from a position in the text, or from a referent, to something with an ID.

```text
Text ──(span: start id .. end id)──▶ Referent ──(relation)──▶ Referent
```

- **Text**: the body of a document, a sequence of text blocks and embedded sections, its text stored in text chunks. Every character has a stable ID, so positions survive edits.
- **Referent**: anything a link can point at: a topic such as a term, a comment, a real thing, a point in time, a place, a tag, a style.
- **Link**: a span of text pointing at a referent (an annotation), or a referent pointing at another referent (a relation). Links have their own IDs, so they can be annotated and can have a period of validity. A link between two referents is labeled with the relation it states, itself a referent, such as 父親: annotating 「B」 as Bさん with 父親 in the details of Aさん mentions Bさん and states Aさん -(父親)-> Bさん by a link from Aさん to Bさん.

Examples:

- In 「あの時君が本を燃やしたから」, the span 「あの時」 links to the timeline point when the book was burned.
- The span 「本」 and the title 『魔法の唱え方』 both link to the same book referent, or to different ones, which states whether they mean the same thing.
- Demonstratives such as 「あれ」 and conjugated verbs link to their meaning, since the link is semantic and does not depend on the surface form.
- Rich-text decoration, similar to HTML and CSS, is a link from a span to a style referent.

## Decided

- **Sync and concurrent editing** are required.
- **Event sourcing for every operation:** the server accepts a command, issues the matching events, and forwards them to the subscribed clients. Each client applies the events to its aggregates to build its state.
- **Shared domain code:** client and server use the same event sourcing definitions, where `handle(state, command)` returns events or an error and `apply(state, event)` returns the next state, both pure.
- **Server-centered:** local editing is handled later by an extension of the same event flow.
- **Web application, on Node.js first.** Hosting on Cloudflare Workers is a goal.
- **Partial loading:** data is split into documents, sections and text chunks. Viewing and editing load only the parts in use.
- **Scale:** tens of thousands of characters plus settings must work comfortably, and the design must not cap growth.
- **Priorities:** data structure, data flow and the data store come first. Concurrency, simplicity of definitions and isolation of side effects are the main criteria. Simplicity here means expressing the system by repeating and combining a few simple structures, such as expressing everything as ID links.
- **Moving text** is a defined operation, not a delete followed by an insert.
- **Real-time input is handled apart from events:** text being typed is synced over a separate channel and becomes a command only when it is committed.
- **Store size and readable history are separate problems:** compaction addresses the size of the event store, and queries over the events address readable history.
- **First use case:** learning notes.
- **Text is ordered per text chunk:** the text chunk, not the document, is the aggregate that orders text edits. It is a unit of synchronization, kept apart from the structure of a document.
- **Text has globally unique IDs**, so text keeps its identity when it moves to another text chunk.
- **A referent's details are a document:** a referent has at most one, whose ID is derived from the referent's, so details are edited, synced and annotated like any other text, and text is followed up to its referent without a query, while neither holds the other's ID and the two never disagree. Every document is the details of a referent. A document has no title: the referent's name stands for it.
- **Each fact is held in one place, one way:** a reference is a field when it is single-valued and says what a thing is or where it belongs, such as a referent's kind and parent, a link's relation and a block's style; every other relation between referents is a link, many-valued, changed without touching either end, and annotated like any other. A tree is held from child to parent.
- **An ID is identity only, and a kind is closed:** what the system behaves on, such as the kinds of referent and of link and the system's styles, is a closed set; what users extend, such as relations and styles of their own, is a vocabulary of referents, named by ID. No ID has a meaning of its own, so no one can own or delete one of the system's by creating a referent with its ID, and every ID a client sends is a UUID.
- **The domain stands alone:** it holds nothing that only access control reads, and checks itself what it needs checked across aggregates; access control follows its events and decides by roles before a command is handled.
- **Duplicate referents are allowed:** creating a referent checks no names, so two referents with the same label can exist. They are reconciled later, such as by a `sameAs` link between them.
- **A comment is a referent:** a comment is a referent of kind `comment` with its text in its details, linked from the span like any other referent, so annotations need no second structure. Its label is the annotated span.
- **Details are created with the referent:** the client that creates a referent creates its details document in the same batch; as the document's ID is derived, a second client that creates it too is refused.
- **A referent's summary is the beginning of its details,** for now: a tooltip shows their first characters.
- **Documents are structured by sections, styled blocks and styled lines** (see [Document Structure](#document-structure)), without fixing the kinds of expression or storing nested data.

## Document Structure

A document has a light structure, such as headings, lists and quotes, without a fixed set of kinds and without nested data: a part of it is a section, a referent whose details are its body, and a body is a flat sequence of blocks, so nesting comes from embedding, one stream per level.

```text
Referent  { kind, label?, derivedName?, aliases, parent }            what it is
Document  { blocks: [ text(TextChunk, style?) | embed(Referent) ] }   the order of its body, by an ID derived from its referent's
TextChunk { document, placement, lineStyles }                         the unit of editing, and the document it belongs to

memo
 └ document: [ text (style heading)「買い物」, text, embed § ]
                                                     └ section, named 食品 from its heading
                                                        └ document: [ text (style heading)「食品」, text ]
```

- **A section is a referent of kind `section`**, headed or not: a break between scenes of a novel has no heading. The level of a heading comes from how deep its section is embedded, with no fixed levels.
- **A section belongs to the document it is first embedded in**, its parent, as a comment belongs to the document it annotates: it takes that document's `Access` and the role that writing in it needs, and it stays out of the workspace's referents. Sections are not moved to another document for now.
- **An embed is a reference**: a section may be embedded in several places besides the one it belongs to, and every embed is read with the document that shows it. Cycles are detected when reading, where the UI builds the tree. Removing the embed in the document a section belongs to deletes the section, its events kept in the store; an embed elsewhere then shows that it was deleted, and removing one elsewhere only removes the reference.
- **A block is a text block or an embed**: a text block is a text chunk with an optional style, such as a heading, so a heading is written, styled and annotated as any text is. The heading of a body is its first block, when that block is styled as a heading; a heading style further in is a style only.
- **The kind of a line is held in its text chunk, by the line break that ends the line**, as an entry to a style, the system's such as `list` or a referent of the user's, so kinds grow as a vocabulary and typing anywhere in the line keeps it. It arrives with the text, in the same order, and adds no stream. No referent is created per line, and lines have no depth, so a list is flat for now.
- **A referent is named by its label, else by a derived name**: the label is optional and given by its user; the derived name is written by a process, as the system actor, from what the server stored, as the first line of the heading, else of the body, cut to the length of a summary, only when it changes. Both are in the referent's stream, so lists read names without reading bodies; with neither, the UI shows the name of the kind, such as 無題のメモ. A memo is titled the same way, by the heading of its body, and a new memo or section has no heading until its first block is made one.
- **Sections are left out of the lists and the candidates by default**, as memos and comments are.

## Proposed Design Directions

These are not decided yet.

### Text as Immutable Pieces and Placement

Text is split into two parts:

- **Piece**: a run of text written by one commit, with a globally unique ID (for example UUIDv7). A piece never changes once written, so it needs no ordering and no aggregate. A character is addressed as piece ID plus offset, so characters need no IDs of their own.
- **Placement**: the ordered list of piece ranges that makes up a text chunk, such as `[(P1, 0..12), (P7, 0..3), (P1, 12..40)]`. Only placement changes.

```text
Chunk placement:    [P1 0..12] [P7 0..3] [P1 12..40]
                         │          │          │
Pieces (immutable):  P1 "…………"   P7 "…"     (same P1)
```

Every edit is a placement change: typing creates a piece and inserts a range of it after a character, deleting removes a range, and moving removes a range in one place and inserts it in another. Deleted text stays in its piece, so history and undo are references to existing text.

Commands refer to characters by ID ("insert after character X"), not by offset, and the client generates the IDs of new pieces and referents inside the command. A command then keeps its meaning when other commands are accepted before it, so concurrent edits to the same text chunk need no `expectedRevision` check. Because the server orders the commands of a text chunk, a full CRDT merge is not needed.

This is the same idea as the rest of the model: a text chunk's body is an ordered list of links to text. A character is placed at most once in a text chunk, so a reference to it is never ambiguous; showing the same text in two places (transclusion) is a link to be rendered, not a second placement.

### Client Prediction by Rebasing Pending Commands

A client keeps two things: the confirmed state, built from server events, and a queue of pending commands. The displayed state is the confirmed state with the pending commands handled and applied on top. When server events arrive, the client applies them to the confirmed state and re-runs the queue on top. Since `handle` and `apply` are pure, re-running them is deterministic.

Offline editing is the same mechanism with a longer queue. The client sends its pending commands, not events, and the server handles them against the current state, so the rule that only the server issues events holds.

### Real-Time Input: Draft, Pending, Confirmed

The client state has three layers, each built on the one below it:

| Layer | Contents | Synced as |
| --- | --- | --- |
| Draft | Text being typed at the cursor, not yet committed | An ephemeral message to other viewers, lossy and last-writer-wins, like cursor positions and selections |
| Pending | Committed commands the server has not yet accepted | Commands |
| Confirmed | State built from server events | Events |

A draft is anchored at a character ID, so it stays valid however late it is committed. It is committed when IME composition ends, at a word boundary, after a short idle time, when the cursor moves, or when the editor loses focus. One commit then produces one command instead of one per keystroke, which keeps the event store small at the source without rewriting it.

### Moving Text

A move changes placement only. The text keeps its piece IDs, so every annotation on it stays attached without being copied.

- **Within a text chunk:** one event, "move the range from character A to character B to after character X".
- **Across text chunks:** each text chunk is its own aggregate, so a move takes one event in each: `rangePlaced` in the target, then `rangeMovedOut` in the source, coordinated by a process manager. The payload is only piece ranges. Placing before removing means that a failure in between leaves the text in both text chunks instead of in neither; a reader may briefly see it twice, but nothing is lost.

Splitting and merging text chunks are moves across text chunks; the kinds of the lines moved go with them.

### Compaction and History

- **Compaction** must not destroy the log: a snapshot plus moving old event segments to cold storage, such as R2. Rewriting stored events would break anything that refers to an event or a version.
- **Readable history** is a read model: events grouped into edit sessions by author, text chunk and time gap, with diffs computed between session boundaries. Named versions can be added as explicit events.

### Aggregate Boundaries

An aggregate is the unit of ordering and consistency. Smaller aggregates process more in parallel.

| Aggregate | Contains |
| --- | --- |
| TextChunk | The placement of one text chunk, and the kinds of its lines |
| Workspace | A container of documents and referents: a name |
| Access | The grants, by user and by group, that the IDs naming it share |
| Assignment | What decides one ID: the `Access` it names, the ID it follows, and what the rules read of it |
| Document | The ordered blocks of the body of the referent its ID is derived from: text blocks, each a text chunk with an optional style, and embedded sections |
| Referent | One referent, a state per kind: kind, an optional label, a derived name, aliases, whether a topic is marked as a relation, and its parent: a workspace for a topic or a memo, or a document, the one a comment annotates or a section belongs to |
| Link | One link: a source (a span of text in a named text chunk, or a referent), a target referent, a kind of a closed set, the relation it states if it is a relation, and optionally a period of validity |

Pieces are immutable values, not aggregates. Annotations, marks and referent-to-referent relations are all links, so there is one structure for them. A link anchored to text refers to characters by piece ID and offset, so it stays valid however the text is moved; its span is read in the current placement order.

References across aggregates are eventually consistent: a link to a missing or forbidden referent is rendered as plain text instead of being rejected.

### Consistency Across Aggregates

An aggregate is sized by the rules that must hold at every moment, not made as small as possible: a rule that must never be broken, even briefly, has to live inside one aggregate. Every other rule across aggregates is kept in one of these ways, preferred in this order:

1. **Tolerate:** make the in-between state valid, or detect it when reading, such as a link to a missing referent rendered as plain text.
2. **Process manager:** a pure `react(state, event)` that returns the next commands, with its own state built from events. A runner outside the domain sends the commands, retries them and records progress. Commands carry IDs derived from the event that caused them, so a retried command is recognized and ignored by the aggregate.
3. **A dedicated aggregate for the rule:** when a rule across many items must hold at every moment, such as unique names, the set it constrains becomes one aggregate.

Checking a read model inside a command handler is only a hint for the user interface, since the read model may be stale.

### Read Models

Backlinks (where a referent is mentioned), the tag hierarchy, search and timelines are projections built asynchronously from events. The relation graph is built the same way, from the `relation` links and the `inverseOf` and `subRelationOf` links between relations; inverses are derived, never stored, so a relation and its inverse cannot disagree. Side effects stay in projections and adapters, outside `handle` and `apply`.

### Data Store and Hosting

The store needs only "append events to a stream with an expected revision" and "read a stream from a revision", plus snapshots. The server is a command side and a query side that share no store, each on Cloudflare with one Durable Object per ID. That of the command side orders the commands of its aggregate one at a time and keeps its streams in its SQLite storage, the source of truth. It tells the others what they need of its events, such as the steps of processes, through an outbox it sends from by RPC. That of the query side answers reads from copies it builds of those events and the inbound references of its ID, and live events are pushed to the connections that subscribe. A read may lag a command. Aggregates are consistent with each other only eventually. The domain code stays free of runtime APIs, so it runs on Node.js and on Workers behind the same store interface. The decisions behind this are in the [plan](plan/202612241032_done_scalable_server.md), and what waits until use calls for it is in the [TODO](TODO.md#once-use-calls-for-it).

### Rich Text

Inline styles are marks: links whose target is a style referent, comparable to a CSS class. New text is a new piece, so it falls outside existing spans; a mark that should grow when text is typed at its boundary, as bold does in most editors, needs the client to extend the link in the same commit. Block structure is in [Document Structure](#document-structure).

## Open Questions

- **Spans cut by a move:** a link whose start and end end up in a different order or in different text chunks. Decide whether rendering clips it, splits it, or shows it as broken; where such a span is now is found by its start for now.
- **Fragmentation:** placement grows by one range per commit. Decide when adjacent ranges of the same piece are merged, and how large a text chunk may grow before it is split; for now, a long body stays one text chunk.
- **Purging text:** deleted text stays in its piece. Decide how to erase text for real, such as a secret pasted by mistake.
- **Draft commit rules:** the exact commit triggers, and whether other viewers see drafts at all.
- **Semantic conflicts:** for example, two users renaming the same referent. Decide between last-writer-wins and rejecting the command and showing the conflict.
- **Relation inference:** relations composed of others, such as 叔母 as a sister of a parent, and the transitive closure of a relation, such as 祖先. Decide how they are defined and how far the graph derives them.
- **Timeline model:** story time differs from narration order, and facts hold for periods. Decide how far the generic relation model covers this before a dedicated model is needed.
- **Read permissions:** commands are authorized by role before the command bus handles them (see the [glossary](Glossary.md)). How `follow` and rendering hide what a viewer cannot read is open, such as an annotation shown over text that a cross-chunk move placed in another document, whose link keeps the `Access` of the chunk it was selected in.
- **User-defined types:** the kinds of referent are a closed set the system behaves on; types and fields a user defines, such as a field 生年月日, would be links labeled with relations. Decide how such a type is declared and shown.
- **Nested lists:** lines have no depth, so a nested list may become a referent of a kind of its own, whose body holds its items, as a section's body holds its blocks.
- **Styles of blocks against kinds of lines:** a heading is the style of a text block, while lists and quotes are kinds of lines. Decide where the line between the two lies, and whether one of them is enough.
- **Lines at the edges:** the last line of a text chunk ends with no line break, so the end of the chunk bounds it or a chunk always ends with one. Merging two lines removes the break of the first, so the second's kind stays unless the client moves the first's kind onto the remaining break in the same flow, as most editors keep the first's.
- **Paragraphs:** a unit per line break, managed apart as `Paragraph`, if blocks need to be referred to or commented on one by one.
- **Editing across blocks:** each text block is edited on its own, so a selection, the caret, Enter and Backspace at its edges, copying and pasting, and an annotation stay within one block. Decide how they cross blocks, and whether an annotation may span several.
- **An embed the reader may not read:** it shows as loading, as the client cannot tell it from one on its way. Decide whether the server tells a reader so, and what the reader sees.
- **Text over blocks:** a summary and a mention read the text chunks of a body itself, so the text of an embedded section is left out. Decide whether they read through embeds.
