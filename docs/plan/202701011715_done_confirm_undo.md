# Confirming an undo

## Intent

Let an undo be seen before it is applied, and try that against undoing at once, also while another user changes the same memo. It is a prototype: it shows in a story alone, and the notebook keeps undoing at once until one is chosen.

```text
Ctrl+Z ─▶ an open plan ─▶ Ctrl+Z longer, Ctrl+Shift+Z shorter ─▶ Enter applies it, Esc or an edit drops it
                 ▲
                 └─ what others change meanwhile, which is told
```

## Decisions

- **The body gives way to what it would be, with the differences marked as in the history.** The same words and colors already tell what was added and removed, and a section is shown open, as all that would change is to be seen.
- **An open plan reaches to an operation and not to a count.** When another user's change has one passed over, a count would go on to an older one that was not shown.
- **A change of what the plan does is told, and Enter then first takes note of it,** as it may arrive right before the key. A change beside it only shows.
- **An edit drops the plan and goes where the caret was,** so that nobody is held in it.
- **The story has two clients of a server in the page,** with buttons for what the other user does, as what matters is when a change arrives. The sessions, the prediction and the rejections are the real ones, and no stored data is touched.

## Steps

1. [x] A plan that reaches to an operation.
2. [x] The open plan, its keys, and the body as it would be.
3. [x] The story, with a test of its own.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | Plan two of three operations, have another client take one of them away, then apply | The third is not taken back | Pass (step 1, `createUndoStacks.spec.ts`) |
| T2 | In the story, lengthen and shorten a plan, then drop it | The body is as before, and nothing was sent | Pass (step 3, `Undo.stories.tsx`) |
| T3 | In the story, have the other user change what an open plan takes back, then press Enter twice | The change is told, and applied by the second | Pass (step 3, `Undo.stories.tsx`) |
| T4 | In the story, type while a plan is open | The plan is dropped, and the character is where the caret was | Pass (step 3, `Undo.stories.tsx`, and with real keys in a browser) |
| T5 | The story with an empty cache of Vite, and the specs and e2e there are | All pass | Pass (step 3: 619 specs, 6 stories, 125 e2e, of which one was corrected and run again) |

## Pending Checks

None. Confirming was chosen.
