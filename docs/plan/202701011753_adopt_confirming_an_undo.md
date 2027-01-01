# Adopting the confirming of an undo

## Intent

Every undo and redo is looked at before it is applied, as [tried in the story](202701011715_done_confirm_undo.md), in the notebook too. The way there is made simpler first, as the trial stood beside what was there: undoing at once goes, a diff of a body is drawn by one component, and one place decides what shows in place of a body.

```text
Ctrl+Z or a button ─▶ an open plan ─▶ Enter: applied, Esc or an edit: dropped
                        │
                        ├─ sticky bar: how many, and the keys
                        ├─ key hints: what the next Ctrl+Z and Ctrl+Shift+Z change
                        └─ marks: what the plan changes, and what came in meanwhile
```

## Decisions

- **Enter applies at once, also after a change by others.** What came in since the plan was opened is marked in a color of its own where it is, in place of a notice and a second Enter. What others do can only have less taken back, so nothing unseen is lost by it.
- **What came in is the difference between the body as the plan was opened and the present,** laid over the difference between the present and the plan, by the IDs of characters, blocks and links as in any diff. Nobody is named, as a rejected command of one's own comes in by the same way.
- **A body shows one of four:** an open plan, a comparison, a past body or the present. Choosing an entry of the history drops the plan.
- **The bar of a past body is one for the outermost body,** above it, as one in a section could not stick, and it names the sections when they alone are of the past.
- **The key hints of an open plan show without Ctrl,** unlike the others, as they are what the plan is steered by. One whose place is not in the body is told in the bar by words.
- **The buttons are beside the history,** in the header for the memo and in the details for theirs, as each has a stack of its own. They do what the keys do.
- **The rule of the untouched referent stays as it is.** It is complex by itself and not touched by this.

## Steps

1. [x] One component for the diff of a body, one place that decides what shows, and a sticky bar for the past.
2. [x] Every undo confirmed, without the way around it, and the state of an open plan apart from the focus and the keys.
3. [x] The marks of what came in meanwhile, and one Enter.
4. [x] The key hints at what the next keys change, and the count at Enter.
5. [x] The buttons.
6. [x] The glossary, the architecture, the requirements and the TODO.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | In the browser, show a past body, alone and in a comparison, and scroll to its end | The bar stays in view | Pass (step 1, `history.e2e.ts`) |
| T2 | In the browser, undo and redo in the memo, in a draft, in a tooltip and in the details, each with Enter | As before the change, once applied | Pass (step 2, `undo.e2e.ts`) |
| T3 | Have another client write, remove and annotate while a plan is open | Each is marked apart from what the plan does | Pass (step 3, `BodyDiff.spec.ts`, `Undo.stories.tsx`) |
| T4 | In the story, have the other user change what an open plan takes back, then press Enter once | What is shown is applied | Pass (step 3, `Undo.stories.tsx`) |
| T5 | In the story, lengthen and shorten a plan | The hints are at what the next keys change, and the count at Enter follows | Pass (step 4, `Undo.stories.tsx`, `undo.e2e.ts`) |
| T6 | In the browser, undo by the buttons in the header and in the details, also from a draft | The same as by the keys | Pass (step 5, `undo.e2e.ts`) |
| T7 | Choose an entry of the history while a plan is open | The plan is dropped, and the past body shows | Pass (step 2, `undo.e2e.ts`) |
| T8 | `pnpm lint`, `pnpm test`, `pnpm test:storybook`, `pnpm test:e2e` | All pass | Pass (625 specs, 6 stories, 129 e2e) |

## Pending Checks

- The look: the color of what came in, and the places of the hints and of the buttons.
