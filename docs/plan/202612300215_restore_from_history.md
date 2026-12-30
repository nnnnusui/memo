# Show annotations in the history, and restore what was removed

## Intent

Tell of annotations in the history as of text, let what an entry removed be taken back from there, and name the button
of the marks by what it shows. This goes on from [Show what an entry changed](202612292314_done_show_body_diff.md).

## Decisions

### Annotations

- **The history of a body has the links whose source is in its text,** those deleted since included. An annotation
  added alone is thus an entry, and joins the edits around it by the rule there is. A relation between two referents is
  in no text, and is left out.
- **A past body has the annotations of its time,** in place of those of the present, as the diff needs those before and
  after an entry anyway. What a tooltip tells of a referent stays that of the present.
- **An annotation that was added or removed is marked on the text it is on,** in the color of the change, and told in
  words over the block, as a rail is. One whose text was removed is not told, as the link is still there.
- **Which links a text chunk ever had is told by what already finds those it has,** which keeps the deleted ones. Each
  link decides on its own who may read it, as a text chunk does.

### Restoring

- **What was removed comes back as itself, under its ID,** rather than as a copy: its annotations show again, and the
  history tells of the same characters. Text, a referent and a link each get a command that takes the removal back.
- **It is an edit of the present,** in the history like any other. The past body stays as it is, and nothing else that the
  entry changed is taken back.
- **What can be restored is offered at the removal that the diff shows:** in a tooltip on removed text and on a removed
  annotation, and by a button on a removed block. It is offered only while it is still gone from the present and has a
  place there, and not while the body is only read.
- **A removed block comes back with the text that it had before the entry,** as a block is mostly emptied before it is
  removed. It goes after the nearest block before it that is still there.
- **A removed section is restored with its embed,** as removing the embed deleted it.

### The Button of the Marks

- **「差分を表示」 as text,** in place of the icon for 「変更箇所を表示」.

## Out of Scope

No button of the web deletes an annotation yet, which is in the [TODO](../TODO.md). Its removal is drawn and can be
restored all the same, once a command brings one.

## Steps

1. [x] The button 「差分を表示」.
2. [x] The commands that restore text, a referent and a link.
3. [x] The links that a text chunk ever had, in the history and in a past body, in memory and on Durable Objects.
4. [x] The open history follows the links, and an entry tells of them.
5. [x] The annotations of a past body, and the marks on those added and removed.
6. [x] Restoring text, blocks, sections and annotations from the diff.
7. [x] The glossary, the architecture, the requirements and the TODO.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | Restore removed characters among some that are visible or moved out | Only the removed ones come back, in their places | Pass (`Placement.spec.ts`) |
| T2 | Restore a deleted referent and a deleted link, and one that is not deleted | They are as before; refused | Pass (core specs) |
| T3 | Restore as an actor who may not write there | Refused | Pass (core specs) |
| T4 | Annotate, delete the annotation, then read the history and the body at each time, on both servers | An entry covers the link; the annotation is there only in between | Pass (`History.spec.ts` of the server in memory, `history.spec.ts` of the worker) |
| T5 | Read as an actor who may not read the link | It is left out | Pass (`History.spec.ts` of the server in memory, `history.spec.ts` of the worker) |
| T6 | Annotate and delete an annotation while the history is open | The entries are those that the server answers | Pass (`HistoryFeed.spec.ts`) |
| T7 | In the browser, choose an entry that annotated a text, then one that deleted the annotation | Marked as added, then as removed, and told in words | Pass (`history.e2e.ts`) |
| T8 | In the browser, restore removed text, a removed block, a removed section and a removed annotation | Each is back in the present, and is no longer offered | Pass (`history.e2e.ts`) |
| T9 | In the browser, show an entry while the body is only read | Nothing is offered to restore | Pass (`history.e2e.ts`) |
| T10 | In the browser, press 「差分を表示」 | The marks hide and show | Pass (`history.e2e.ts`) |
| T11 | `pnpm lint`, `pnpm test`, `pnpm test:lint-plugins`, `pnpm test:e2e` | All pass | Pass (510 specs, 59 of the lint plugin, 73 browser tests) |

## Pending Checks

None.
