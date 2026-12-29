# Show what an entry changed

## Intent

Mark in a past body what the chosen entry of the history changed. This is the last of the three steps that
[List the history of a body](202612281430_done_list_history.md) began, after
[Show a body as it was](202612292205_done_show_past_body.md).

## Decisions

- **An entry is compared with what was right before it,** as that is what choosing it asks for. Entries do not overlap,
  so the body right before the first event of an entry is well defined. Comparing any two entries is left for later.
- **The two are two past bodies,** read by the request there is. Nothing changes on the servers.
- **Characters are compared by their IDs,** not by their text. What was removed keeps its place in the placement, so it
  shows where it was, and no algorithm has to guess what became what. Text that was removed and typed again is thus both.
- **The changes are marked in the body after the entry:** what was added is highlighted, and what was removed is struck
  out in its place, a whole block too. A changed line break is drawn, as it would not be seen otherwise.
- **A block that was added or removed has the rail of a section,** in the color of the change, so that an empty one shows
  too. The rail of a section takes that color itself.
- **What neither shows is told in words over the block:** that its style or that of its lines changed, and that text moved
  within it. That blocks changed their order is told over the body. When
  nothing differs, such as after an edit that was taken back, that is told too.
- **The marks are shown first, and can be turned off** to read the body alone. Turning them off holds for the entries
  chosen next, until the present is shown again.
- **A masked section shows that it was added or removed,** and nothing of its text.

## Steps

1. [x] Share the reading of the characters of a placement, which the edit status has for itself.
2. [x] What differs between the blocks of two bodies, and between two states of a text.
3. [x] The marks in the past body, the button for them, and the reading of the body before the entry.
4. [x] The glossary, the architecture and the TODO.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | Compare two bodies with blocks added, removed, styled and moved | Each is told, a removed one after the block it followed | Pass (`BlockDiff.spec.ts`) |
| T2 | Compare two states of a text with characters written, removed, written and removed in between, and moved | Each is told, the removed ones in their places | Pass (`TextDiff.spec.ts`) |
| T3 | Compare a text that moved to another text chunk | Removed in the one, added in the other | Pass (`TextDiff.spec.ts`) |
| T4 | In the browser, choose an entry that added, removed and changed text and blocks | The marks show, and the button hides and shows them | Pass (`history.e2e.ts`) |
| T5 | In the browser, choose the first entry | Everything is added | Pass (`history.e2e.ts`) |
| T6 | In the browser, choose an entry that left nothing changed | That is told | Pass (`history.e2e.ts`) |
| T7 | In the browser, choose an entry that added a section | The masked section has the rail of an added block | Pass (`history.e2e.ts`) |
| T8 | `pnpm lint`, `pnpm test`, `pnpm test:lint-plugins`, `pnpm test:e2e` | All pass | Pass (477 unit, 59 of the lint plugin, 69 in the browser) |

## Pending Checks

None.
