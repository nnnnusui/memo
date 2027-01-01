# Moving blocks

## Intent

Let a user move a text block or a section anywhere in the body that shows it, in and out of sections, by dragging it, by buttons and by the keyboard. What a block holds keeps its IDs, so its annotations, its history and what refers to it go with it.

```text
drag ────────┐
buttons ─────┼─▶ place ─▶ steps: moveBlock, or moveBlockIn then moveBlockOut ─▶ one flow, which an undo takes back
cut & paste ─┘                                   └─ process ─▶ the text chunk or the section belongs to the new document
```

## Decisions

### Moving Between Documents

Each section has a document of its own, so most moves cross documents, which `moveBlock` cannot.

| New command | What | Why |
| --- | --- | --- |
| `document.moveBlockIn` | Places a block that comes from the document `from`, after the last of `previous` that is still there | Apart from `addBlock`, as only this takes over what the block holds |
| `document.moveBlockOut` | Takes a block out that went to the document `to` | Apart from `removeBlock`, which deletes the section of an embed |
| `textChunk.moveAsPartOf`, `referent.moveAsPartOf` | Has a text chunk or a section belong to another document, for the system alone | See below |

- **The same block moves, and not a copy of it.** Annotations point at characters, and the history at text chunks. The cross-chunk move of text would keep the characters, but makes a new text chunk, and its events cannot be taken back.
- **A process has what the block holds belong to the new document,** as it answers `blockMovedIn`. Were it a step of the client, an undo would have to send it before the block comes back, and the flow after it, and no order fits both.
- **The block is placed before it is taken out,** so that a failure in between shows it twice rather than not at all.
- **A move is refused once what the block holds belongs to another document than `from`,** so that of two users who move one block at the same time the later is refused, rather than both placing it. A section is not moved into itself either, which two users could bring about by moving two sections into each other. Both are checks, as they read other aggregates.
- **What is moved follows the new document for its access,** and takes its access over if it had that of the document it left.
- **A section that is left without a block goes,** as when its last block is removed.

### History

- **A text chunk is in the history of a body only for the time that it was in it.** What was written in it before it came, or after it went, belongs to the history of another body.
- **A block that moved out is not offered to be restored,** as it is elsewhere. That a diff tells it as removed stays in the TODO, with the other marks on what has moved.

### Where a Block May Go

- **Every place in the outermost body and the sections in it,** but for those that the way of adding a block leaves out already: before a heading that starts a body, and a section at the start of a section.
- **A heading stays where it is,** since it names its body. Taking the heading style off makes it a text that moves.

### Buttons and Keys

- **The buttons that take an empty text in and out of sections do so for any text,** by the same steps. The arrow keys stay with an empty text, as in others they move the caret.
- **Up and down go through every place in the order of the page,** in and out of sections too, so that each place is reached by two buttons.
- **A block can be picked up, and then moved to where a button is pressed,** for a place far away, which neither a drag nor single steps reach well.
- **Ctrl+X picks up the block in focus while nothing is selected, and Ctrl+V moves it after the one in focus.** The clipboard has a mark of it, so that pasting something copied later pastes that. Copying is left alone, as nothing places a block twice.

### Dragging

- **A text is dragged by a grip on its left, and a section by its rail.** The text itself is for selecting.
- **`Sortable` is a compound component that knows nothing of blocks:** `List`, `Item`, `Grip`, `Slot` and `Ghost`, by nested lists of items with IDs. It adds behavior through `as` and draws nothing, so an item can be a selectable one at the same time.
- **The place follows from the nearer edge of the item under the pointer.** Where several places are at one height, such as the end of a section and after it, the edge tells which, and the column of the gutter that the pointer is in tells it too: on the column of a rail, beside that section. Going straight down from a grip thus stays on the level of what is dragged.
- **A slot opens at the place it would go to, and what is dragged stays in its old place, faint.** The slot is where the pointer is already, so the page does not jump under it.
- **Only the name of what is dragged follows the pointer,** rather than the block itself, which may be a section of any length and holds editable text.
- **The page scrolls while the pointer is near its upper or lower edge.**

## Steps

- [x] 1. Domain: the commands, the process, the checks, the policy, the assignments and the names, on both servers.
- [x] 2. History: only the time that a text chunk was in the body; nothing that moved is offered to be restored.
- [x] 3. `Nesting`: the places of a body, the steps of a move, and taking any text in and out of sections; undo of these.
- [x] 4. Buttons: in and out for any text, up and down, and picking up a block.
- [x] 5. Cut and paste.
- [x] 6. `Sortable`, with a story, also of items that can be selected.
- [x] 7. Dragging text blocks and sections in a body.
- [x] 8. Documents: glossary, architecture, requirements and TODO.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | Move a text and a section between documents, on each server | The block is in the new one only, its content belongs to that, and the section is not deleted | Pass (step 1, `LocalServer.spec.ts`, `durableObjects.spec.ts`) |
| T2 | Move one block from two clients at once; move a section into itself | The later move, and that into itself, are refused | Pass (step 1, `Checks.spec.ts`, `durableObjects.spec.ts`) |
| T3 | Move a text out of a body, write in it, and read both histories | Each has what was done while the text was in it | Pass (step 2, `History.spec.ts`, `HistoryFeed.spec.ts`) |
| T4 | Move a block through every place with up and down, then undo and redo each way of moving | Every place once, and the body as before | Pass (step 3, `Moving.spec.ts`, `createUndoStacks.spec.ts`) |
| T5 | In the browser, move a text with an annotation into a section by each button, then reload | It is there with its annotation | Pass (step 4, `move.e2e.ts`) |
| T6 | In the browser, cut and paste a text and a section; cut one, copy text, and paste | The block moves; the text is pasted | Pass (step 5, `move.e2e.ts`) |
| T7 | In the browser, drag a text and a section into, out of and between sections; press Escape in a drag | They move, a slot shows where to, and Escape leaves all as it was | Pass (step 7, `move.e2e.ts`) |
| T8 | Open the story of `Sortable` | Items are sorted, also between nested lists, and selected | Pass (step 6, `Sortable.stories.tsx`) |
| T9 | `pnpm lint`, `pnpm test`, `pnpm test:storybook`, `pnpm test:e2e` | All pass | Pass (step 8) |

## Pending Checks

None.
