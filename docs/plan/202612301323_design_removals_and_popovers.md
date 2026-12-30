# Design the removals and the popovers

## Intent

Settle the first item of what is next in the [TODO](../TODO.md): how what restores from a diff looks beside what sends a rejected edit again, and how the removals of a text differ from each other. A removal being sent and a rejected one differ by the color of a thin line alone, which is hardly seen at the usual size.

## Decisions

Made by the user from the candidates of step 1, with the thinking in the [design notes](../DesignNotes.md).

- **What restores from a diff looks as what sends a rejected edit again,** in the colors of the page. Only the toolbar on a selection keeps its inverted colors, so the choice of a look by what a toolbar acts on is gone from the code.
- **It is placed as the other is too,** next to the text by the common rule rather than over its end as the toolbar on a selection.
- **The removals stay as they are.**
- **The thinking is kept in a document of this project,** apart from the architecture, as notes on cases rather than principles.

## Steps

1. [x] **Critical:** the candidates in a story, for the user to choose from.
2. [x] The chosen looks in the web, and the story of the candidates removed.
3. [x] The architecture, the glossary, the design notes and the TODO.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | Open the story of the popovers | Only the toolbar on a selection has inverted colors | Pass (step 2) |
| T2 | In the browser, open what restores a removed block and a removed text of a diff | They have the same color, and restore as before | Pass (step 2, `history.e2e.ts`) |
| T3 | `pnpm lint`, `pnpm test`, `pnpm test:storybook`, `pnpm test:e2e` | All pass | Pass (step 3, 73 browser tests) |

## Pending Checks

None.
