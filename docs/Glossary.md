# Glossary

What each term of this project means, and the text it is shown with on screen. A term names the same thing in the code, in PascalCase or camelCase; "In code" is filled where the name differs or is hard to find. How things work is in the [architecture](ARCHITECTURE.md).

## Text

| Term | Meaning | In code |
| --- | --- | --- |
| Document | The body of a referent: the order of its blocks | |
| Block | One item of a document: a text block or an embed | |
| Text block | A text chunk with an optional style | `Block` of kind `text` |
| Embed | A referent shown in place in a document | `Block` of kind `embed` |
| Text chunk | The unit that orders text edits | |
| Moving a block | Putting a block at another place of its document or of another, along with what it holds | `Moving` |
| Style | What says how a block or a line is shown: one of the system's, or a referent of the user's | `StyleRef`, `SystemStyle` |
| Line style | The kind of one line, such as a list item or a quote | |
| Piece | A run of text written by one commit, which never changes | |
| Character reference | One character: a piece and a code point offset in it | `CharRef` |
| Span | Consecutive characters of one piece | |
| Placement | The ordered spans that make up a text chunk, each visible, removed or moved out | |
| Tombstone | A removed or moved-out span kept in placement | `EntryState` |
| Cross-chunk move | A move of text from one text chunk to another | |

## Referents and Links

| Term | On screen | Meaning | In code |
| --- | --- | --- | --- |
| Referent | 参照先 | Anything with an ID that a link can point at | |
| Kind (of a referent) | | What the system treats a referent as: topic, comment, memo or section | `ReferentKind` |
| Topic | トピック | What a span is about, such as a term or a subject | |
| Comment | コメント | A remark on a span of a document | |
| Memo | メモ | A page of a workspace | |
| Section | セクション | A part of a document, headed or not | |
| Details | 詳細 | The document that describes a referent | |
| Summary | | The first characters of a referent's details | `Referents.summarize` |
| Label | 名前 | The name a user gives a referent | |
| Derived name | | The name the system takes from a referent's body | |
| Alias | | Another name of a referent | |
| Promotion | 昇格 | Making a comment a topic, or a topic a relation | `promote`, `markAsRelation` |
| Link | | What joins a source to a target, each a span of text or a referent | |
| Kind (of a link) | | What a link means to the system: refers to, relation, inverse of or sub-relation of | `LinkKind` |
| Annotation | 注釈 | A link from a span to a referent | `refersTo` |
| Mention | 言及されている箇所 | An annotation seen from its referent | |
| Related referent | 関連する参照先 | A referent linked with another without a relation | `Referents.related` |
| Relation | 関係 | A topic marked to label the links between referents, such as 父親 or 分野 | `asRelation` |
| Subject | 主語 | The referent a relation is stated from: the source of a link, or the one whose details hold the span | |
| Inverse | 逆関係 | The relation read from the other end, such as 子 for 親; its own for a symmetric one, such as 兄弟 | `inverseOf` |
| Sub-relation | 上位関係 | A relation narrower than another, such as 父親 of 親 | `subRelationOf` |
| Relation edge | | One edge of the relation graph: stated by a link, derived as the inverse of a stated one, or a mention | |
| Candidate | | A referent that a selected span may refer to | |

## Event Sourcing

| Term | Meaning | In code |
| --- | --- | --- |
| Aggregate | The unit of ordering and consistency, which handles commands and applies events of one stream | |
| Domain entity | The definition of an aggregate, by the states it can be in | |
| Command | A request to an aggregate | |
| Event | A fact that an aggregate accepted | |
| Stream | The events of one aggregate, named `<kind>:<id>` | |
| Revision | An event's place in its stream, from 1, and the state after it; 0 before the first | |
| Facts (of a stream) | Its revision, and who created and last changed it and when | `StreamFacts` |
| Target | The kind and the ID of the aggregate a command is sent to | |
| Idempotency key | What has a command take effect once, however often it is sent | |
| Check | A rule of an aggregate that reads other aggregates | |
| Process manager | A pure function that answers events with the next commands of a process across aggregates | |
| Effect | A command that the system sends because an event was stored | |
| Flow | The commands of one operation of a user, submitted together | |
| Revert (an event) | To take back what an event did, by further commands | `revert`, `reverts` |
| Snapshot | The state of a stream at a revision, kept to load it sooner | |
| History (of a body) | The changes of a document, of every text chunk it holds or held, and of the annotations on them, as entries | |
| Entry (of a history) | Changes that one actor made to a body without a long pause or another actor's change in between | `HistoryEntry` |
| Past body | A body as it was at a point in time, with its annotations | `PastBody` |
| Diff | What tells two past bodies apart, or a past body from the present: of an entry, what it changed between the past bodies right before and after it | `BlockDiff`, `TextDiff`, `AnnotationDiff` |
| Comparison | A past body and the present body side by side, with what is the same in both level with each other | `BodyComparison` |
| Restoring | Bringing what was removed back to the present, under its own ID | `Restoring` |

## Server

| Term | Meaning | In code |
| --- | --- | --- |
| Command side | The part of the server that decides commands and stores their events | |
| Query side | The part of the server that answers reads, from copies it builds of the events | |
| Outbox | What sends the stored events on until they are accepted | |
| Lane | One consumer's place in the stored events | |
| Discovery query | A question whose answer is the IDs to read, such as the links on a text chunk | |
| Topic (of a subscription) | What a client subscribes to: a stream, or the answer of a discovery query | |
| Aggregate DO | The Durable Object that decides the commands to one ID and stores their events | |
| Projection DO | The Durable Object that answers the reads of one ID | |
| Fanout DO | The Durable Object that keeps who subscribes to the topics of one ID | |
| Realtime DO | The Durable Object that holds the WebSocket of one connection | |
| User DO | The Durable Object that keeps the sessions of one user | |

## Access Control

| Term | Meaning | In code |
| --- | --- | --- |
| Actor | Who sends a command: a user, a guest or the system | |
| User | Someone signed in with a provider | |
| Guest | Someone not signed in, named by an ID the server issued | `anonymous` |
| Session | A browser in which a user is signed in | |
| Workspace | The container of the referents and documents of a group of people | |
| Access | A set of grants that many IDs share: a permission tag to a user | |
| Assignment | What names the access that decides an ID | |
| Follow | To take one's assignment from another ID, such as a text chunk from its document | `follows` |
| Parent | What a referent or a document belongs to | |
| Creator | The actor of the first event of an ID | |
| Grant | A role given to a user or a group by an access | |
| Group | Everyone, readers who are not signed in included, or every signed-in user | |
| Role | What an actor may do, each including the ones before it: viewer, commenter, annotator, editor, owner | |
| Viewer | Reads | |
| Commenter | Adds comments, and changes or removes their own | |
| Annotator | Creates and changes annotations and referents other than memos | |
| Editor | Writes memos, and the text of documents | |
| Owner | Grants and revokes roles | |
| Policy | What decides whether an actor's role allows a command | |
| Domain default | The authority of a command that the policy leaves to the rule of its aggregate | |

## Client

| Term | Meaning | In code |
| --- | --- | --- |
| Client session | One client of the server, sending as one actor | |
| Replica | A client's state of one stream | |
| Layer | One state of a replica: the confirmed one, or that after a pending or a rejected command | |
| Prediction | Showing a command's result before the server answers | |
| View, read (of a stream) | Its state without, and with, the rejected commands | |
| Origin | Where a shown state comes from: fresh, cache, or a pending or rejected command | |
| Caught up | Holding every event that the query side held at the time | |
| Local answer | What the client's own commands add to the answer of a discovery query | |
| Retain | To claim a stream for as long as it is shown | |
| Grace period | How long a released stream stays subscribed | |
| Forget | To drop a stream that the actor may no longer read | |
| Resend, discard | To send a rejected operation again, or to drop it | |
| Failed read | What a client keeps failing to read | |
| Draft | Text being typed, not yet a command | |
| Commit (a draft) | To turn a draft into commands | |
| Hold (a flow) | To keep a flow to the client, which shows it by prediction, until it is sent or dropped | |
| Prediction | What commands would lead to on what a client holds, without sending them | `Prediction` |
| Undo, redo | To take back the last operation of a user, or to do again what was taken back last | |
| Undo stack | The operations done in an outermost body that can be taken back, and those that can be done again | `UndoStack` |
| Undo plan | Which operations an undo or a redo would take back or do again, and what would be after it, with nothing changed yet | `UndoPlan` |
| Open plan | The undo plan that a user is looking at, before applying or dropping it | `createOpenPlan` |
| Interim change | What came into a body while an undo plan of it is open | `interim` |

## Screen

| Term | On screen | Meaning | In code |
| --- | --- | --- | --- |
| Notebook | メモ帳 | The top page: the memos and topics of a workspace | |
| Prototype | prototype | The page of clients side by side, for trying what they see of each other | |
| Pane | | One client of the prototype | `ClientPane` |
| Body view | | A referent's body, with its embeds in place | |
| Editable text | | The text of a text chunk, edited in place | |
| Text mark | | An annotation as shown on the text | |
| Edit status | | Whether the client's own edit is pending or rejected, shown in the text | |
| Status-only | | Shown in the text only for a status, and not part of it | |
| Block toolbars | ブロックの操作、直後に追加 | The toolbar above a block that holds the focus, on how it stands in its body, for adding before it, for moving it or for restoring it from a diff, and the one below, for adding after it | `BlockToolbars` |
| Section toolbars | セクションの操作、直後に追加 | The block toolbars of a section, which holds the focus while anything in it does | `BlockToolbars` |
| Rail | | The vertical line on the left of a section, or of a block that a diff shows as added or removed | `Rail` |
| Grip | | What an item is dragged by: of a section its rail, of a text what shows over its left edge under the pointer | `Grip` |
| Slot | | What opens at the place where the dragged item would go | `Slot` |
| Ghost | | What follows the pointer in place of the dragged item | `Ghost` |
| Sortable | | Lists of items that are put in another order, or in another of the lists, by dragging them | `createSortable` |
| Picked-up block | 移動先を選ぶ | A block that is to be moved to the place chosen next | `picked` |
| Bubble menu | 選択範囲の操作 | The toolbar over a selection | |
| Focus tree | | Which part of the page holds the focus, where a popover belongs to the part that opens it | `createFocusTree` |
| Roving focus | | A group of controls that is one stop of Tab, in which the arrow keys choose the active one | `RovingFocus` |
| Key binding | | What a part of the page does on a key, told by its guide | `bindKeys` |
| Key guide | 操作ガイド | What a key, or a press where the pointer is, does right now, in a few words | `KeyGuide`, `KeyGuideList` |
| Key hint | | A key shown on the page while Ctrl is held by itself or an undo plan is open, at the place it leads to or acts on | `StyleKeyHint` |
| Annotate panel | | The choices for annotating a selection | |
| Detail view | | All there is of one referent | `ReferentDetail` |
| Relation map | 関係性マップ | The relation edges of a workspace as a graph | |
| Side panel | 関係 | The relations of the referent in focus | `RelationSidePanel` |
| History column | 履歴 | The histories of the memo shown, of sections in it, or of both, on the left of the memo | `HistorySplit` |
| Access panel | 権限設定 | The roles on a workspace and a document | |
| Toast | | A notice at the edge of the screen | |
| Read-only mode | 閲覧モード | A part shown without the means of editing it | `ReadOnly` |
| Edit scope | | A part read by default and edited on its own | |
