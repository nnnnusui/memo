# Hint the arrow keys, and where Ctrl+Enter adds a text

## Intent

Have the page tell, while Ctrl is held, what the arrow keys do where they do something, and at which level Ctrl+Enter adds a text. At present the hints are only of Ctrl+., of Ctrl+Enter and of the up and down keys between the toolbars of a block.

## Decisions

Made with the user as the work went on, which this records.

- **The keys shown while Ctrl is held are key hints,** in the glossary and in the code, apart from the key guide, which is the list that always shows.
- **In a toolbar, the left and right keys show over the items beside the active one.** None shows for a key that goes around an end, as the item it leads to is not on that side, nor where there is only one item.
- **In an empty text, the left and right keys show where they take it in or out of a section now.**
- **The left and right keys work with Ctrl held too,** as holding it is what shows them. This goes for choosing an annotation in a text that is only read as well.
- **Ctrl+Enter does nothing in an empty text,** so that empty texts do not pile up. Also at the end of a section, where it led out before: only the arrow keys and the buttons change the level. The button that adds after the text stays.
- **The line of where Ctrl+Enter adds a text branches off the rail of the section that the text goes into,** as `└──`, and is straight where there is no rail. Its place comes from the depth of the rails, not from measuring.
- **The line shows as Ctrl goes down,** and its key hint once Ctrl is held.
- **The toolbar of a selection gives way once Ctrl+. leads on from it:** faint from the toolbars of its text, and hidden from those further on, by the order that the toolbars of sections follow. Ctrl does not make it solid again, as it would cover the toolbar just reached.

## Steps

1. [x] The term, and one name in the code.
2. [x] The key hints in a toolbar.
3. [x] Ctrl+Enter in an empty text.
4. [x] The key hints in an empty text.
5. [x] No change of level by Ctrl+Enter.
6. [x] The line from the rail.
7. [x] The line as Ctrl goes down.
8. [x] The toolbar of a selection.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | In the browser, hold Ctrl in a toolbar of one item and of three, and go along it | The keys are over the items beside the active one, and none around an end or for one item | Pass (step 2, `notebook.e2e.ts`) |
| T2 | In the browser, press Ctrl+Enter in an empty text, in one alone in a section, in one that ends a section, and from the toolbar | Nothing is added or moved | Pass (step 5, `notebook.e2e.ts`) |
| T3 | In the browser, hold Ctrl in an empty text and press the arrow keys | Only the keys that move it now show, and they work with Ctrl held | Pass (step 4, `notebook.e2e.ts`) |
| T4 | In the browser, hold Ctrl in a nested text, and at each section around it | The line starts at the rail of the section that the text goes into, or at the text in the outermost body | Pass (step 6, `notebook.e2e.ts`) |
| T5 | In the browser, press Ctrl with the clock stopped | The line shows, and its key does not | Pass (step 7, `notebook.e2e.ts`) |
| T6 | In the browser, go by Ctrl+. from a selection through the toolbars of its text and of its section, and back by Escape | The toolbar of the selection is faint, then hidden, then as before | Pass (step 8, `notebook.e2e.ts`) |
| T7 | `pnpm lint`, `pnpm test`, `pnpm test:storybook`, `pnpm test:e2e` | All pass | Pass (step 8, 118 browser tests) |

## Pending Checks

None.
