# Reach the popovers from the keyboard

## Intent

Let what the popovers offer be used without a pointer: the toolbars of a block, of a section and of a selection, and what restores from a diff. They open beside the text while the focus stays in it, and are at the end of the page, so that Tab does not lead to them.

## Decisions

- **Ctrl+. moves the focus into a popover,** chosen by the user over Alt+F10, the convention of editors with toolbars. Alt alone opens the menu of browsers on Windows, and is held for other keys.
- **The nearest comes first, and pressing again goes to the next:** those of the block with the focus, the one opened last before the others, then those of the section around it. The toolbars of a selection and of its block are open at once. One with nothing to focus is passed over.
- **Escape brings the focus back and leaves the popover open,** as closing the toolbar of a selection clears the selection. Escape outside closes it as before.
- **Tab past the last part, and Shift+Tab past the first, bring it back too,** as the popovers are at the end of the page, where Tab would leave it.
- **The caret or the selection comes back with the focus,** kept apart, as an input in a popover takes it. After an action that cleared the selection, it is a caret at its end, so that the toolbar of the selection does not open again.
- **Once an action closes the popover, the focus goes back too,** unless the action moves it, as adding a text does.
- **The arrow keys move within a toolbar,** as its role promises, besides Tab.
- **The focus is followed in a tree of the parts,** apart from the tree of the page: a popover belongs to the part that opens it, though it is at the end of the page. What stays open while it is in use, where the keys lead and where the focus returns are all told from it, in place of handlers in each part.

## Out of Scope

- What opens by pointing at a text being edited, such as on a rejected edit, whose actions are in its toast too.
- Where the focus goes once restoring takes away what held it.

## Steps

1. [x] The focus tree, and the toolbars, the tooltips and the keys on it.
2. [x] The browser tests.
3. [x] The architecture, the glossary and the TODO.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | Move the focus among a section, a block in it and their popovers | The region with the focus, the order of the popovers and the origin follow | Pass (step 1, `createFocusTree.spec.ts`) |
| T2 | In the browser, type, press Ctrl+., the arrow keys and Escape, Tab or Shift+Tab | The focus goes along the toolbar and back to the caret, where typing goes on | Pass (step 2, `notebook.e2e.ts`) |
| T3 | In the browser, select a text and press Ctrl+. twice, then Escape | The toolbar of the selection, then that of the block; the selection is kept | Pass (step 2, `notebook.e2e.ts`) |
| T4 | In the browser, annotate a selection by the keyboard alone | The panel opens, and the caret is back where the selection ended | Pass (step 2, `notebook.e2e.ts`) |
| T5 | In the browser, reach the toolbar of a section, and restore a removed block and a removed text | Each is reached, and restored by Enter | Pass (step 2, `notebook.e2e.ts`, `history.e2e.ts`) |
| T6 | `pnpm lint`, `pnpm test`, `pnpm test:storybook`, `pnpm test:e2e`, the build of `@/web` | All pass | Pass (step 3, 76 browser tests) |

## Pending Checks

None.
