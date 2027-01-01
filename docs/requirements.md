# Requirements

A general-purpose text workspace where any range of text can carry extra structure as an ID link: to a term, a concept, a point in a timeline, a tag, or a style. Learning notes, blog posts and novels are three uses of the same model of text, referents and links, with learning notes first.

This document tells what the product has to do and what is still open. How it does it is in the [architecture](ARCHITECTURE.md), the terms are in the [glossary](Glossary.md), and the remaining work is in the [TODO](TODO.md).

## Use Cases

| Use case | Needs |
| --- | --- |
| Learning notes | Annotations, related links and aliases on terms; relations between concepts; hierarchical tags |
| Blog | Public viewing and editing on the web; permissions; opening a long text in the middle and fetching the parts before and after it while scrolling |
| Novel | Notes on vocabulary and setting; viewing history and diffs; timeline, places and relations as states and transitions |

### What a Link Expresses

- In 「あの時君が本を燃やしたから」, the span 「あの時」 links to the point in the timeline when the book was burned.
- The span 「本」 and the title 『魔法の唱え方』 link to the same book, or to different ones, which states whether they mean the same thing.
- Demonstratives such as 「あれ」 and conjugated verbs link to their meaning, whatever their surface form.
- Annotating 「B」 as Bさん with 父親 in the details of Aさん mentions Bさん, and states Aさん -(父親)-> Bさん.
- Decoration, as in HTML and CSS, is a link from a span to a style.

### Learning Notes

| Use case | Flow |
| --- | --- |
| Annotate with an existing referent | Select a span, choose 「注釈を付ける」, and pick a referent from a search by label and alias, which starts from the span. When the span reads differently from the label, such as 「ES」, optionally add it as an alias |
| Annotate with a new topic | The same start, then register a new topic labeled with the span |
| Add a comment | The same start, then write a comment |
| Write a memo | Add a memo to the notebook and write its text, annotated like any other, with sections in it |
| Move a block | Drag a text by the grip at its left edge, or a section by its rail, to any place in the memo, in and out of sections. Or use the buttons on it, which take it one step up, down, in or out, or to where another button is pressed then, or cut it and paste it after another |
| Remove an annotation | Hover the span and remove it, or remove a mention of a referent in its details. What it refers to stays |
| Undo and redo | Ctrl+Z takes back what was done last in the memo, or in the details, that holds the focus, and Ctrl+Shift+Z or Ctrl+Y does it again, also after the page is loaded again. Each has a button too. Press on to go further, see what would change, and apply it all with Enter. What others did meanwhile stays |
| Take back a removal | Choose an entry of the history, see what it removed, and restore a text, a block, a section or an annotation of it |
| Promote a referent | Make a comment a topic, or let a topic be used as a relation too, or no longer: a relation in use lists its uses, to be removed first |
| Glance at a referent | Hover an annotated span, or reach it from the keyboard: its label, a summary, and its relations, those with the referent whose details hold the span first, to be changed there |
| Read and edit a referent | Open it: label, aliases, details, mentions, relations and related referents. The details are edited in place like any text |
| State a relation | While annotating a span in the details of a referent, pick a relation or name a new one, and see it drawn at once |
| Define a relation | Pick or name its inverse, make it symmetric, or add a broader relation |
| Draw a relation map | Choose the relations, the referent to center on and how far, and the layout: 血縁 layered by 親 draws a family tree, every relation between people a chart of who knows whom, the relations of learning notes a map of concepts |

## Requirements

- **Sync and concurrent editing:** what one client writes shows at the others at once, and edits made at the same time are all kept.
- **Moving text** is an operation of its own, not a delete followed by an insert, so what is attached to the text goes with it.
- **Partial loading:** viewing and editing load only the parts in use.
- **Scale:** tens of thousands of characters plus settings work comfortably, and the design does not cap growth.
- **Roles and sharing:** who may read, comment, annotate, edit and grant is decided per workspace, and for a part of it on its own.
- **A light document structure:** headings, sections, lists and quotes, without a fixed set of kinds. A section may have no heading, such as a break between scenes.
- **Users extend the vocabulary:** relations and styles of their own stand beside those of the system, and nothing a user renames or deletes breaks what the system does.
- **Duplicate referents are allowed:** two may have the same label, and are reconciled later, such as by a `sameAs` link.
- **Priorities:** the data structure, the data flow and the data store come first, judged by concurrency, by the isolation of side effects, and by simplicity, which here means expressing the system by repeating and combining a few simple structures.

## Directions

What is not built yet, with the direction it is to take.

- **Text being typed** is synced to other viewers as an ephemeral message, lossy and last-writer-wins like a cursor position, apart from events. It is anchored at a character, so that it stays valid however late it is committed.
- **Offline editing** is a longer queue of pending commands, which the server handles against the state it then has.
- **The size of the event store** is addressed by snapshots and by moving old events to cold storage, never by rewriting stored events, which would break what refers to one.
- **Readable history** is a read model of one body, open to whoever may read it: events grouped into edit sessions by author and time gap, over all the text chunks of the body and the annotations on them, with diffs between them, and named versions as events of their own. An embedded section has a history of its own.
- **Search, the tag hierarchy and timelines** are read models built from events.
- **Styles of text** are links whose target is a style. A mark that should grow when text is typed at its boundary, as bold does in most editors, is extended by the client in the same commit.
- **The same text in two places** is a link to be rendered, not a second placement.

## Open Questions

- **Spans cut by a move:** a link whose start and end end up in a different order or in different text chunks. Decide whether rendering clips it, splits it, or shows it as broken; where such a span is now is found by its start for now.
- **Fragmentation:** placement grows by one range per commit. Decide when adjacent ranges of the same piece are merged, and how large a text chunk may grow before it is split; for now, a long body stays one text chunk.
- **Purging text:** deleted text stays in its piece. Decide how to erase text for real, such as a secret pasted by mistake.
- **Draft commit rules:** the exact commit triggers, and whether other viewers see drafts at all.
- **Semantic conflicts:** for example, two users renaming the same referent. Decide between last-writer-wins and rejecting the command and showing the conflict.
- **Relation inference:** relations composed of others, such as 叔母 as a sister of a parent, and the transitive closure of a relation, such as 祖先. Decide how they are defined and how far the graph derives them.
- **Timeline model:** story time differs from narration order, and facts hold for periods. Decide how far the generic relation model covers this before a dedicated model is needed.
- **Read permissions:** how what a viewer cannot read is hidden inside what they can, such as an annotation shown over text that a cross-chunk move placed in another document, whose link keeps the `Access` of the chunk it was selected in.
- **User-defined types:** the kinds of referent are a closed set the system behaves on; types and fields a user defines, such as a field 生年月日, would be links labeled with relations. Decide how such a type is declared and shown.
- **Nested lists:** lines have no depth, so a nested list may become a referent of a kind of its own, whose body holds its items, as a section's body holds its blocks.
- **Styles of blocks against kinds of lines:** a heading is the style of a text block, while lists and quotes are kinds of lines. Decide where the line between the two lies, and whether one of them is enough.
- **Lines at the edges:** the last line of a text chunk ends with no line break, so the end of the chunk bounds it or a chunk always ends with one. Merging two lines removes the break of the first, so the second's kind stays unless the client moves the first's kind onto the remaining break in the same flow, as most editors keep the first's.
- **Paragraphs:** a unit per line break, managed apart as `Paragraph`, if blocks need to be referred to or commented on one by one.
- **Editing across blocks:** each text block is edited on its own, so a selection, the caret, Enter and Backspace at its edges, copying and pasting, and an annotation stay within one block. Decide how they cross blocks, and whether an annotation may span several.
- **An embed the reader may not read:** it shows as loading, as the client cannot tell it from one on its way. Decide whether the server tells a reader so, and what the reader sees.
- **Text over blocks:** a summary and a mention read the text chunks of a body itself, so the text of an embedded section is left out. Decide whether they read through embeds.
