# Reach the tooltips of a text from the keyboard

## Intent

Let what shows by pointing at a text, such as the details of an annotation, be opened and used without a pointer, both while the text is edited and while it is only read. This goes on from [Reach the popovers from the keyboard](202612301400_done_reach_popovers_by_keyboard.md), which left it out.

## Decisions

Made with the user, but for the last three.

- **While editing, the caret chooses the tooltip:** that of the marked text it is in, or at an end of. It shows as Ctrl goes down, until Ctrl is let go or another key follows, as in Ctrl+C. It first waited for the moment that the key at a toolbar does, which the user found too slow.
- **Ctrl+. opens it at once and goes into it,** before the toolbars of the block and the sections. After the last, Ctrl+. goes back to the text rather than round to the first popover, and the key shows at the caret, or at the annotation chosen while reading, as it does at a toolbar. With a selection it leads to the toolbar of the selection as before, as the selection is what one is about to act on.
- **While reading, each text is a stop of Tab,** as while editing, whether it has annotations or not. Tab from one annotation to the next would jump far in a text with few.
- **While reading, the left and right arrow keys choose an annotation in the text,** and show its tooltip until Escape or until the focus leaves the text. The first is chosen from what is in view, so that a long text does not jump, and nothing follows the last. The up and down keys, Home and End scroll as ever.
- **What moves within a tooltip is Ctrl+., Tab and Escape,** as in every popover.
- **A rejected edit is reached in the same way,** as its actions are in a tooltip of the same kind.
- **A text is a region of the focus tree of its own.** That a tooltip and the toolbar of a selection come before the toolbar of the block then follows from the tree, and so does when the focus has left the text.
- **What Ctrl+. may open is offered by the region,** so that what handles the focus knows nothing of texts and annotations.

## Out of Scope

- Selecting characters by the keyboard while reading, to annotate them. Editing is switched on for that.
- The marks of a past body.

## Steps

1. [x] The text as a region, and what a region offers to Ctrl+. in the focus tree.
2. [x] The tooltip at the caret while editing.
3. [x] The stops of Tab and the arrow keys while reading.
4. [x] The architecture, the glossary, the requirements and the TODO.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | Ask the focus tree for what is offered from inside and outside a region, and from a popover | Only the innermost region with something to open, and none from a popover | Pass (step 1, `createFocusTree.spec.ts`) |
| T2 | In the browser, hold Ctrl with the caret in, at each end of, and away from an annotation, then let go | The tooltip shows only in and at the ends, and closes | Pass (step 2, `notebook.e2e.ts`) |
| T3 | In the browser, type in an annotated text and press Ctrl+. at once, then again, then Escape | The tooltip, then the toolbar of the block, then the caret, where typing goes on | Pass (step 2, `notebook.e2e.ts`) |
| T4 | In the browser, remove an annotation by the keyboard alone | It goes, and the caret is back in the text | Pass (step 2, `notebook.e2e.ts`) |
| T5 | In the browser, reach the actions on a rejected edit by Ctrl+. | They have the focus, and discard the edit | Pass (step 2, `prototype.e2e.ts`) |
| T6 | In the browser, read a memo and press Tab, the arrow keys, Ctrl+. and Escape | The texts are stops, the annotations are chosen in order and stay at the last, and the focus goes in and back | Pass (step 3, `notebook.e2e.ts`) |
| T8 | In the browser, press Ctrl in an annotation, then C | The tooltip shows at once, before the key at the toolbars does, and closes by the second key | Pass (`notebook.e2e.ts`) |
| T9 | In the browser, press Ctrl+. until the last popover, then once more | The focus and the caret are back in the text | Pass (`notebook.e2e.ts`) |
| T10 | In the browser, go into the last popover by Ctrl+. and hold Ctrl | The key shows at the caret, and only there | Pass (`notebook.e2e.ts`) |
| T11 | In the browser, choose an annotation while reading, go into its tooltip and hold Ctrl | The key shows at the annotation | Pass (`notebook.e2e.ts`) |
| T7 | `pnpm lint`, `pnpm test`, `pnpm test:storybook`, `pnpm test:e2e` | All pass | Pass (step 4, 96 browser tests) |

## Pending Checks

None.
