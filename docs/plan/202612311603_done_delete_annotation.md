# Delete an annotation

## Intent

Let whoever may annotate take an annotation away again. The domain and the policy have the command already; only the screen lacks it.

## Decisions

- **The tooltip of an annotation has a button that removes it,** one for each annotation where several overlap. It is offered where annotating is, so also while the text is only read, and without a confirmation, as the history restores what was removed.
- **The list of mentions in the detail view has one too,** while the view is edited. What was annotated may be gone from the text, and such an annotation has no tooltip to remove it from.
- **Only the link goes.** A topic stays, and so does a relation stated in the same step, which is a link of its own. A comment is reached only from its span, and is reached again once the annotation is restored.
- **An annotation being sent or rejected has no such button.** A rejected one is discarded as before.
- **A rejected removal leaves the annotation shown,** as the server still has it, and is told below the text, where it can be sent again or discarded. Until now the text read links through the rejected commands too, which would hide it.
- **An annotation whose text is gone stays as it is,** decided by the user: the list of mentions tells that its range is not shown, and the relation map keeps its edge.

## Out of Scope

- Reaching the tooltip from the keyboard, which gets a plan of its own.
- An annotation that lost only its first or last character, which no longer shows in the text. It is recorded in the [TODO](../TODO.md).

## Steps

1. [x] The marks of a text keep an annotation whose removal is rejected, and its tooltip has the button.
2. [x] The button in the list of mentions.
3. [x] The browser tests.
4. [x] The architecture, the requirements and the TODO.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | In the browser, remove an annotation from its tooltip, in a pane that edits and in one that reads | It goes in both panes, and its topic stays | Pass (step 3, `prototype.e2e.ts`) |
| T2 | In the browser, remove an annotation as a user whom the server refuses | It stays shown, the refusal is told below the text, and sending it again once allowed removes it | Pass (step 3, `prototype.e2e.ts`) |
| T3 | In the browser, remove an annotated text, then the mention from the detail view | The mention tells that its range is not shown, then goes | Pass (step 3, `prototype.e2e.ts`) |
| T4 | In the browser, open the tooltip as a viewer, and of an annotation being sent | No button to remove it | Pass (step 3, `prototype.e2e.ts`) |
| T5 | `pnpm lint`, `pnpm test`, `pnpm test:storybook`, `pnpm test:e2e` | All pass | Pass (step 4) |

## Pending Checks

None.
