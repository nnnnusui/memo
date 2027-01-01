# Add blocks right after the one in focus

## Intent

Have a body being edited laid out as it is while it is read, with what adds a block still in reach. At present every body ends with a row of buttons, so those of nested sections pile up at their end, and the toolbar of a block adds before it, which its icons do not tell.

## Decisions

Made with the user. A first version, with one bar on the right that followed the text in the order of Tab, was tried and given up.

- **A block in focus has a toolbar above it, which acts on it and adds before it, and one below it, which adds after it.** They float and take no room. Where each is tells where the block goes, so the icons need not. This is so for a section too, beside its rail.
- **The two are one stop of Ctrl+.,** which goes to the upper one. The up and down arrow keys switch between them, and the left and right ones go along each. Tab leads past them, as Ctrl+Enter serves for most of what is added.
- **No body ends with buttons of its own,** but one without a block, in which nothing can have the focus.
- **Ctrl+Enter adds a text after the block in focus,** also from its toolbar, without asking which kind. The list of guides tells of it.
- **Ctrl+Enter in an empty text that ends a section moves it out,** to after the section, as Enter in an empty item ends a list. The only block of a section stays.
- **An empty text goes in and out of sections step by step,** by buttons of its toolbar, and by the left and right arrow keys from when it is added until something is written. Out of a section it comes to a new section beside that one, then to the section around, and the way in is the same way back.
- **A section does not start with a section,** neither this way nor by the buttons that add one, so that no level is skipped.
- **A text before others in its section does not go out,** as their order would change.
- **A section goes with its last block,** and so does one around it that has nothing else, however the block is removed.
- **The toolbars are faint,** as they are over the text. Both of a block are solid while either has the focus, while a section itself has it by a press on its rail, and from the moment that Ctrl goes down. One under the pointer is solid too.
- **From the toolbars of a section, those that Ctrl+. came from and leads to next show too.**
- **Holding Ctrl tells of the up and down keys only from within the toolbars,** as from the text they move the caret. They work while Ctrl is still held from Ctrl+..
- **Holding Ctrl marks where Ctrl+Enter adds a text,** by a green line across the body at that place with the key above it.

## Out of Scope

- Buttons between blocks that show by pointing there.
- A menu of kinds by typing `/`.
- Moving blocks, and so taking a text that is written in or out of a section.

## Steps

1. [x] The bar after the block in focus, in place of the buttons that end each section and of most that add before.
2. [x] Ctrl+Enter, and making an empty text a section.
3. [x] The architecture and the glossary.
4. [x] The toolbars above and below in place of the bar, as a component of their own, and no buttons at the end of the memo.
5. [x] Going in and out of sections, in place of making an empty text a section.
6. [x] Removing a section with its last block.
7. [x] Faint toolbars.
8. [x] The toolbars beside those with the focus.
9. [x] The key at the other toolbar.
10. [x] The mark of where Ctrl+Enter adds a text.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | Place a box below an anchor, with and without room there | Below it, or inside its lower edge and in view | Pass (step 4, `place.spec.ts`) |
| T2 | In the browser, focus a text that another block follows | A toolbar above and one below it, and no block moves | Pass (step 4, `notebook.e2e.ts`) |
| T3 | In the browser, focus a text in nested sections, then press the rail of each | The lower toolbars are at the lower end of the text and of the nearest section, and add after it | Pass (step 4, `notebook.e2e.ts`) |
| T4 | In the browser, press Ctrl+. from a text, the arrow keys, then Tab, Escape or Ctrl+. from either toolbar | The up and down keys switch, and the others lead back to the text | Pass (step 4, `notebook.e2e.ts`) |
| T5 | In the browser, press Ctrl+Enter in a text, in its toolbar, and at a section | A text is added right after each, and has the focus | Pass (step 2, `notebook.e2e.ts`) |
| T7 | In the browser, press Ctrl+Enter in the empty last text of a nested section, until it is out | It goes out one section at a time | Pass (step 2, `notebook.e2e.ts`) |
| T9 | In the browser, remove the only block of a memo | Buttons that add the first show, until there is one | Pass (step 4, `notebook.e2e.ts`) |
| T6 | Move an empty text out of nested sections and back, and from where it cannot go | One step at a time, by the same way back, and no level skipped | Pass (step 5, `Nesting.spec.ts`, `notebook.e2e.ts`) |
| T10 | Remove the only block of a section, also of one that is alone in another | The sections left without a block go, and the outermost body stays | Pass (step 6, `Nesting.spec.ts`, `notebook.e2e.ts`) |
| T11 | In the browser, focus a text, press Ctrl, go into a toolbar, and press a rail | Faint, solid at once, then both of the block, and both of the section | Pass (step 7, `notebook.e2e.ts`) |
| T12 | In the browser, go by Ctrl+. through the toolbars of three nested sections | Those right before and after the ones with the focus show | Pass (step 8, `createFocusTree.spec.ts`, `notebook.e2e.ts`) |
| T13 | In the browser, hold Ctrl in a text and then in each of its toolbars | The arrow key shows at the other toolbar, only from within them | Pass (step 9, `notebook.e2e.ts`) |
| T14 | In the browser, hold Ctrl in a text, at a section, in its toolbar, and in a tooltip | The line is at the end of the text or the section, and none from the tooltip | Pass (step 10, `notebook.e2e.ts`) |
| T8 | `pnpm lint`, `pnpm test`, `pnpm test:storybook`, `pnpm test:e2e` | All pass | Pass (step 10, 567 specs, 4 stories, 107 browser tests in two shards, as their data outgrows `/dev/shm` in one run) |

## Pending Checks

None.
