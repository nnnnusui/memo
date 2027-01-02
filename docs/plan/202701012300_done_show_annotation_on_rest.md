# Showing an annotation on what is left of its text

## Intent

Keep an annotation on the text for as long as any of its text is left. Now it goes out of the text as soon as its first or its last character is removed, while its link, its mention and the relation map keep it. An agent that rewrites words would cause this all the time, so it comes before [the MCP server](202701012246_add_mcp_server.md).

```text
annotated       京都タワー
「ー」 removed    京都タワ      now: no annotation    then: 京都タワ
all removed                    no annotation, and its mention says so
「ー」 restored   京都タワー    as it was, with nothing to repair
```

## Findings

- **Nothing is lost in the data.** A removed character stays in the placement as a tombstone, so the place of both ends is known, and `Placement.visibleSpansIn` already gives what shows between them.
- **The links are found as before.** `linksOfChunk` goes by the piece that a span starts in, which stays placed. The server needs no change, and no stored event or state changes.
- **Only the screen asks for both ends to be visible,** in `Referents.marks`, `Referents.mentionText` and `ChangedPlace`.
- **Showing what is left would have annotations grow by typing.** New text goes right after the visible character before it, and so before the tombstones there. Tried on 「Kyoto」 annotated as a whole:

  | Edit | Between the two ends then |
  | --- | --- |
  | The last letter replaced by `O` | `KyotO`: the new letter is in |
  | The first letter replaced by `k` | `yoto`: the new letter is out |

  With the last character gone, whatever is typed in its place is in, and so is all that is typed on from there.

## Decisions

### What Shows

- **An annotation shows from the first to the last visible character between its ends,** the ends included, whether or not these are visible themselves. With none visible it does not show.
- **The link keeps its ends.** So restoring, an undo and a redo bring the whole annotation back by themselves, and what two users remove at the same time needs no rule.
- **An end that was moved out to another text chunk, or that is not in this one, shows nothing,** as now. What to do with a span that a move cut is an [open question](../requirements.md#open-questions) of its own.
- **It is the same everywhere:** the text, its tooltip, the mentions, a past body, a diff and a comparison, and the caret after an undo.
- **A diff tells of the removed text, and not of a changed annotation,** as the link did not change.
- **A mention of which nothing is left stays in the list** as 「(表示されていない範囲)」, where it can be removed, as now. Deleting the link along with the text would be one more thing for a restore to bring back.

### Where Typed Text Goes

**Text typed at an edge of an annotation is never in it,** as is so while its edge is visible. An annotation then only ever shrinks by editing, until what was removed comes back.

- **Among the tombstones at the place of the edit, the new text goes after those that end an annotation, and before those that start one.** When both cannot be, as where one annotation ends inside another, it goes after the last that ends one.
- **The client decides this,** as it knows the annotations. The command stays `writeText`, which takes a removed character for `after` already.
- **In the middle of an annotation nothing changes:** what is typed there is in it, a replaced letter included.
- **Correcting the first or the last letter leaves that letter out** of the annotation. Nothing tells a correction from typing on, and an annotation that is a letter short is easier to see and to mend than one that took in a sentence.

## Steps

1. [x] The range that a span shows in, from the placement, in `@/core`, quick where both ends are visible.
2. [x] Marks, mentions, diffs, comparisons and the caret by it.
3. [x] The place of typed text: `VisibleText.diff` is given the placement and the ends of the annotations, and `VisibleText.edited` the new text, as a removed character for `after` does not tell it the place.
4. [x] A browser test, and `pnpm test:perf page` against the numbers before.
5. [x] The architecture, and the item in the TODO removed.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | Remove the first character of an annotated text, the last, and both | The rest shows the annotation, with its tooltip, and the mention reads the rest | Passed, in `undo.e2e.ts`. The two ends are removed in drafts of their own: one draft that changes both is one replacement of all between them, as a draft becomes one change |
| T2 | Remove all of it | No annotation in the text, and the mention says that it is not shown | Passed, in `undo.e2e.ts` |
| T3 | After T1 and T2, undo; and restore from the history | The whole annotation shows again | Passed, in `undo.e2e.ts` and `history.e2e.ts` |
| T4 | Remove the last character, and type on without a space, before and after the draft is committed | What is typed is not in the annotation | Passed, in `undo.e2e.ts` and `VisibleText.spec.ts` |
| T5 | The same at the first character | The same | Passed, as T4 |
| T6 | Two annotations next to each other: remove the last character of one and the first of the other, and type there | It is in neither | Passed, in `VisibleText.spec.ts` |
| T7 | Type in the middle, and replace a letter there | It is in the annotation | Passed for typing, in `undo.e2e.ts`, and for a replaced letter, in `VisibleText.spec.ts` |
| T8 | Two clients, one removing the first character and one the last | Both show the middle | Passed, in `prototype.e2e.ts` |
| T9 | Move the last character to another text chunk, by commands | The annotation does not show, as before | Passed for the range alone, in `Placement.spec.ts`; not tried on the screen |
| T10 | In the history, an entry that removed an edge, beside the present too | The annotation shows on what was left, and is not told as changed | Passed, in `history.e2e.ts` |
| T11 | After typing at an edge, go on typing | The caret stays where it was | Passed, in `undo.e2e.ts` |
| T12 | The large notebook of the measurements | No slower than before, beyond the noise | Passed: three runs each, one after the other, opened it in 219 to 225 ms, and in 229 to 256 ms on `main`. Typing with 1000 annotations took 430 ms, and 441 ms before |
| T13 | `pnpm lint`, `pnpm test`, `pnpm test:storybook`, `pnpm test:e2e` | All pass | Passed |
| T14 | Type at either edge, and look before the draft is committed, also with an input method | What is typed shows out of the annotation from the start | Failed at first, as the browser put it into the element of the annotation; passed since, in `undo.e2e.ts` |
| T15 | Type the first letter of an annotation once more, right before it | It is not in the annotation | Failed at first, as the change was taken to be one letter to the right; passed since, in `undo.e2e.ts` |

## Out of Scope

- **Carrying an annotation over to text that replaces all of it.** An agent that replaces an annotated term annotates the new one by its tool, and the user sees both in the proposal.
