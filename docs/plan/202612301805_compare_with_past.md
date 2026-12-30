# Show the present and a past body side by side

## Intent

Let a past body be read next to the present one, with what is the same level with each other as in a split diff, so that an old version can be looked at while the present is written. It goes on from [Show what an entry changed](202612292314_done_show_body_diff.md).

## Decisions

- **A button in the history column switches to it,** and stays on as other entries are chosen. While the present is chosen there is nothing to compare, and the memo shows as ever. The detail view has no room for two columns, and goes on showing one body at a time.
- **The past is on the left and the present on the right,** as a diff has them. The present can be edited as ever, and what was removed can be restored from the past.
- **The marks tell what differs between the two columns,** not what the entry changed: red on the left for what is gone from the present, green on the right for what came since. The button that turns the marks off is that of a past body.
- **Both columns scroll as one,** and space is added above what is higher up in its column, in place of two columns that follow each other: what is level stays level wherever one looks.
- **What is level are blocks, and lines up to a line break.** Two lines are the same when they share a character by its ID, as the diff has it. A line that wraps is as high as it is, and what changed places is left where it is.
- **The space is no element,** but a margin of the block or a box that CSS generates before the line, as the caret and the reading of an edited text would meet an element.
- **A section stays masked on the left until its history is in the list,** and is there in full on the right. While only the history of a section is in the list, the rest of the left is the present, only to be read.

## Steps

1. [ ] What to level with what, and by how much space.
2. [ ] What differs, told on the text of the past and on that of the present.
3. [ ] The columns, their button, and the space in them.
4. [ ] The tests in the browser.
5. [ ] The glossary, the architecture, the requirements and the TODO.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |

## Pending Checks
