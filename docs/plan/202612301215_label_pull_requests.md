# Label pull requests and issues by their commits

## Intent

Have the lists of pull requests and issues tell at a glance what each is about, and which an agent made.

## Decisions

- **A label is named by the prefix of the commits it stands for,** such as `:lipstick:`, which GitHub shows as the emoji alone. It refuses a name of nothing but the emoji itself. Prefixes of one kind share a label, and commits without a prefix have `:sparkles:`.
- **Work beside a feature is told only where it reaches files that the feature did not change,** as the rest is a part of the feature. A document does not count as such a file.
- **Documents are told only where there is nothing else,** as every branch brings some.
- **A pull request gives its labels to the issues that it closes,** as the words to search for are in the issue. There they are only added, and never taken off.
- **The script is apart from the workflow,** so that it is tested, and run by hand for a pull request that is merged already.
- **`plan-branch` gives the label `🤖plan` itself,** as nearly every commit names an AI. The skill is changed in its source, and installed from there.

GitHub orders the labels of an item by the letters of their names, whatever emoji and signs are in them, and has no setting for it. The order wanted, the agent first and then the feature, is given up for names without text.

## Steps

1. [x] The labels that commits lead to, and the script that gives them.
2. [x] The workflow that runs it.
3. [x] The label of what `plan-branch` makes.
4. [x] The labels on GitHub, and on the pull requests and issues there are.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | Give commits with a feature and other work, on the same files and on others | Only the work on other files is told beside the feature | Pass (step 1, by the specs) |
| T2 | Give commits of documents, alone and beside others | Told only alone | Pass (step 1, by the specs) |
| T3 | Run the script for each merged pull request | Each and its issue have the labels, and the issue keeps those it had | Pass (step 4) |
| T4 | Run the script for one of them again | Nothing changes | Pass (step 4) |
| T5 | Search the pull requests and the issues by a label | They are found | Pass (step 4) |
| T6 | `pnpm lint`, `pnpm test` | All pass | Pass (step 1, 514 specs) |

The workflow is checked by the pull request of this plan, which it labels as it is opened.

## Pending Checks

None.
