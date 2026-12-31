# Fix the warnings of Solid

## Intent

The development build of Solid tells of reads that do not update, work done twice and rows built anew for nothing. The browser tests bring out about 1,400 such reports, which come from few places. Repair each at its cause, as the skills `agent-loops` of `@solidjs/diagnostics` and `reactivity-diagnostics` of `solid-js` tell, so that the console is quiet and a new report is noticed.

## Decisions

- **No report is silenced:** neither by `untrack`, nor by putting off a write, nor by a list of codes to pass over.
- **The runs of an edited text are drawn by the component itself,** keyed by the drawing, in place of a root rendered from an effect. The element is still emptied first, as the browser may have added to it.
- **An edge of a relation is known by its kind and its link,** as the graph is made anew with every change. The key is in `RelationGraph`, beside what makes the edges.

## Findings

| Code | Reports | Where | Repair |
| --- | --- | --- | --- |
| `STRICT_READ_UNTRACKED` | 652 | `EditableText`, the text drawn last, read in the effect that draws | Keep the characters drawn in a variable, as nothing follows them |
| `FLUSH_IN_EFFECT_CALLBACK` | 493 | `EditableText`, `render` in an effect | Draw in the component |
| `STRICT_READ_UNTRACKED` | 135 | `Popover.Content` and `BlockToolbar`, the placement chosen in an effect | Choose it in a memo, read where the effect tracks |
| `STRICT_READ_UNTRACKED` | 36 | `ReferentSearch`, the first text to search for | A signal derived from the prop, which follows another span |
| `STRICT_READ_UNTRACKED` | 6 | `PastBodyView`, the referent whose body is kept | Read it where the effect tracks |
| `STRICT_READ_UNTRACKED` | 3 | `Toasts`, the toasts left as one is closed | Take them from the write |
| `EFFECT_RELAY_TEAR` | 45 | `Notebook`, whether the samples are being stored | Derive it |
| `EFFECT_RELAY_TEAR` | 2 | `EditableText`, the placeholder | Read the text given rather than the one drawn |
| `UNSTABLE_LIST_IDENTITY` | 23 | The lists of relations | Key the rows by the edge |
| `ABANDONED_FLIGHTS` | 10 | `ReferentTip`, the summary while its details load | Wait once, until the details are known |

## Steps

1. [x] The reads in the effects of the popovers, the past body and the toasts, and the text to search for.
2. [x] The states that effects pass on.
3. [x] The rows of relations.
4. [x] The summary of a tooltip.
5. [x] The drawing of an edited text.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | `pnpm lint`, `pnpm test`, `pnpm test:storybook` and the build of `@/web` | All pass | Pass (after step 5: 540 specs and 4 stories) |
| T2 | `pnpm test:e2e`, recording the reports of Solid in the console of every page | All pass, with no report | Pass (after step 5: 88 tests, one of them new; no report, of 1,405 before) |
| T3 | Open every story, recording the same | No report | Pass (after step 5; Storybook itself warns of a package of its own that is deprecated) |

## Pending Checks

None.
