# Structured documents

## Intent

Give documents a light structure, such as headings, lists and quotes, without fixing which kinds of expression exist
and without storing nested data. A part of a document, headed or not, is a referent of kind `section` whose details
are its body, and a body is a flat sequence of styled text blocks and embedded sections, so nesting comes from
embedding, one stream per level.

```text
memo「買い物」
 └ document: [ text, embed §, embed § ]
                       └ section (named 食品, from its heading)
                          └ document: [ text (style heading)「食品」, text, embed § ]
```

## Decisions

- **The editing unit is renamed `TextChunk`**, from the `Section` aggregate: the unit that orders text edits, a matter
  of synchronization rather than of the data's design. It stays apart from referents, as a referent is small and read
  widely, by lists, tooltips and candidates, while text is large and read when opened, and as writing text and
  changing a referent are authorized apart.
- **A section is a referent of kind `section`**, with its body as its details. A heading, when it has one, is a text
  block of its body styled as a heading, so it is written, styled and annotated as any text is; a section without one,
  such as a break between scenes of a novel, has none. The level of a heading comes from how deep its section is
  embedded, with no fixed levels.
- **A referent has at most one details document, named by its field `details`**, in place of the `describedBy` link
  and of the document's own `parent` and `title`: the pairing is held once, the scope tree takes the referent that
  names a document as its parent, and the referent's name stands for the title.
- **A document is the order of a body, kept apart from its referent**: a referent is small and read widely, by lists,
  tooltips and candidates, while the order of a body is read when it is opened, and changing it is writing, which is
  authorized as text is. Each item is a text block, a text chunk with an optional style such as a heading, or an
  embedded section, so a block is placed, styled and moved by one command on the document.

```text
Referent  { kind, label?, derivedName?, aliases, parent, details }    what it is
Document  { blocks: [ text(TextChunk, style?) | embed(Referent) ] }   the order of its body
TextChunk { placement, lineStyles }                                   the unit of editing
```

- **A section belongs to the document it is first embedded in**, its `parent`, as a comment belongs to the document it
  annotates: it inherits that document's roles, stays out of the workspace's referents, and is found under it by the
  scope tree. Writing its body needs the role of writing that document, so a section of a memo needs editor and one in
  a topic's details annotator. Sections are not moved to another document for now, so the parent never changes.
- **An embed is a reference**: a section may be embedded in several places besides the one it belongs to. Cycles are
  detected when reading, where the web UI builds the tree. Removing the embed in the document a section belongs to
  deletes the section, its events kept in the store; an embed elsewhere then shows that it was deleted, and removing
  one elsewhere only removes the reference.
- **The heading is the first block, when it is styled as a heading**; a heading style further in is a style only.
- **A memo is titled as a section is**: its title is the heading block of its body, and it is shown by
  `label ?? derivedName ?? the name of its kind`, such as 無題のメモ, so a new memo needs no label.
- **Kinds of lines within text, such as lists and quotes, are held in the text chunk, by the line break that ends each
  line**, as a link-like entry to a style referent such as 「リスト」, so kinds grow as a vocabulary: `lineStyles` by
  that character, set by `lineStyled` and cleared by `lineUnstyled`. Typing anywhere in the line keeps it; it arrives
  with the text, in the same order, and adds no stream; a cross-chunk move carries it. No referent is created per
  line.

```text
lineStyles: { <the line break's CharRef>: { style: ReferentId } }
```

- **A label is optional, and a derived name is written when the body is edited**: a process manager follows the
  events of documents and text chunks and, as the system actor, sets the referent's `derivedName` to the text of its
  heading block, else the first line of its body, cut to the length of a summary, only when that value changes; the
  first line alone keeps edits further in from renaming it. It reads what the server stored, so the name follows the
  final text whoever edits it; which referent a chunk belongs to is in the scope tree. A referent is shown by `label ?? derivedName`, both in its own stream, so lists read names without
  reading bodies; with neither, the UI shows what its kind is called, such as 無題の区切り. The label and the derived
  name are kept apart, so naming a referent never conflicts with editing its heading.
- **Sections are left out of the lists and the candidates by default**, as memos and comments are.
- **No automatic split**: a long body without headings stays one long text chunk for now.

## Open questions

Decided when they come up.

- **Lists**: lines have no depth for now, so a list is flat. A nested list may become a referent of a kind of its own,
  whose body holds its items, as a section's holds its blocks, rather than lines with a depth.
- **Styles of blocks against kinds of lines**: a heading is the style of a text block of the document, while lists and
  quotes within a text are styles of its lines. Where the line between the two lies, and whether one of them is
  enough, is open.
- **Lines at the edges**: the last line of a chunk ends with no line break, so the end of the chunk bounds it or a
  chunk always ends with one. Merging two lines removes the break of the first, so the second's kind stays, unless the
  client moves the first's kind onto the remaining break in the same flow, as most editors keep the first's.
- **Paragraphs**: a unit per line break, managed apart as `Paragraph`, if blocks need to be referred to or commented
  on one by one.
- **Whether the policy may authorize creating a document from the referent that names it**: with the pairing held by
  the referent alone, creating a document is decided by what `referent.created` recorded before it, rather than by a
  parent in its own payload; the flow already sends the referent first.

## Steps

1. Rewrite `docs/requirements.md`: the decisions and open questions above, as its document structure, and text chunks
   in place of sections as the unit of editing. `docs/ARCHITECTURE.md` and the Glossary describe what is built, so
   each later step updates them as it builds its part.
2. Rename the `Section` aggregate to `TextChunk`, with its stream kind, IDs, events, read models and UI names.
3. Domain: `Referent.details` in place of the `describedBy` link and the document's `parent` and `title`, with the
   scope tree and the policy reading it; an optional label; the kind `section`, its parent and the role of writing
   it; the document's items as styled text blocks or embeds, with the commands that add, style, move and remove them,
   removing the owning embed deleting its section; the policy of each.
4. The process manager of derived names, and the kinds of lines in text chunks, with how the editable text shows them.
5. Web UI: adding a section and its heading, rendering embeds in place with cycle detection, showing a referent by its
   derived name, and leaving sections out of the lists and the candidates. To decide there: editing across blocks
   (selecting, moving the caret, Enter and Backspace at their edges, copying and pasting), and annotations within one
   block; an embed the reader may not read; and the summary and the text of a mention over blocks and embeds. Every
   embed is read with the document that shows it. A memo's title is edited as its heading block.
6. Tests and e2e for each step, with `docs/ARCHITECTURE.md` and the Glossary updated in each; mark this plan as done.
