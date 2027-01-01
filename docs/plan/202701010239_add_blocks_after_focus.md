# Add blocks right after the one in focus

## Intent

Have a body being edited laid out as it is while it is read, with what adds a block still in reach. At present every body ends with a row of buttons, so those of nested sections pile up at their end, and the toolbar of a block adds before it, which its icons do not tell.

## Decisions

The gist was made with the user; the looks are to be judged once it runs.

- **One bar adds a text or a section after the block in focus.** It floats at the lower end of that block and takes no room. Where it is tells where the block goes, so its icons need not.
- **The bar of a section shows only while the section itself is in focus,** by a press on its rail or from its toolbar, and not while a text in it is. So there is never more than one.
- **The bar follows the text in the order of Tab.** It is on the right, clear of the start of the next text and of the buttons that end the memo.
- **Only the outermost body ends with buttons of its own,** as does one without a block, in which nothing can have the focus. The last block of the outermost body needs no bar above them.
- **The toolbar of a block adds before it only at the start of a body,** the one place that is after nothing. A text with no other action has no toolbar.
- **Ctrl+Enter adds a text after the block in focus,** also from its toolbar, without asking which kind. The list of guides tells of it.
- **An empty text becomes a section from its toolbar,** so that the kind can follow the key.
- **Ctrl+Enter in an empty text that ends a section moves it out,** to after the section, as Enter in an empty item ends a list. The only block of a section stays.

## Out of Scope

- Buttons between blocks that show by pointing there.
- A menu of kinds by typing `/`.
- Moving blocks.

## Steps

1. [x] The bar after the block in focus, in place of the buttons that end each section and of most that add before.
2. [x] Ctrl+Enter, and making an empty text a section.
3. [x] The architecture and the glossary.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | Ask the focus tree whether the focus is at a section, from the section, its toolbar, and a text in it | Only from the first two | Pass (step 1, `createFocusTree.spec.ts`) |
| T2 | In the browser, focus a text that another block follows | One bar at its lower end, and no block moves | Pass (step 1, `notebook.e2e.ts`) |
| T3 | In the browser, focus a text in nested sections, then press the rail of each | One bar at a time, of the text and then of each section, which adds after it | Pass (step 1, `notebook.e2e.ts`) |
| T4 | In the browser, press Tab from a text, then the arrow keys and Enter | The bar is the next stop, and the block added has the focus | Pass (step 1, `notebook.e2e.ts`) |
| T5 | In the browser, press Ctrl+Enter in a text, in its toolbar, and at a section | A text is added right after each, and has the focus | Pass (step 2, `notebook.e2e.ts`) |
| T6 | In the browser, make an empty text a section | A section is in its place, and its text has the focus | Pass (step 2, `notebook.e2e.ts`) |
| T7 | In the browser, press Ctrl+Enter in the empty last text of a nested section, until it is out | It goes out one section at a time | Pass (step 2, `notebook.e2e.ts`) |
| T8 | `pnpm lint`, `pnpm test`, `pnpm test:storybook`, `pnpm test:e2e` | All pass | Pass (step 3, 557 specs, 4 stories, 100 browser tests) |

## Pending Checks

- How the bar looks and where it is: whether on the right is in reach, and whether it covers too much of the next block.
- Whether one more stop of Tab at each block is acceptable.
- Whether the color of the rail alone tells enough where a block goes: at the end of nested sections, the bar of the last text and that of a section around it are at the same place.
- Whether the icon that makes an empty text a section tells so.
