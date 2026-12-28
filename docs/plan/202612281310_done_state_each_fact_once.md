# State each fact once

## Intent

Bring the comments and documents in line with the Documentation instructions, so that a fact is read and kept up in one
place. Doc comments hold about 36,000 words over 290 files and the four documents 20,000, much of it the same facts told
two to four times.

| Place | Now | After |
| --- | --- | --- |
| Doc comments | Nearly every symbol has one, mostly retelling its name, a glossary term or the architecture | Only a circumstance or a contract the code cannot tell |
| `Glossary.md` | Definitions with the behavior of each term | What each term means, and its name in the code where that differs |
| `ARCHITECTURE.md` | The contents of each module and the steps of each function | Structure, flow, and why each was chosen |
| `requirements.md` | Decided design, directions called undecided though they are built, and open questions | Use cases, what the product must do, what is not built or decided |

## Decisions

- **A comment stays when removing it would let a reader make a wrong change.** What is dropped for being in the glossary
  or the architecture is looked up there first, and moved there when it is missing and concerns the whole application.
- **`@/command` and `@/query` set the measure.** For example, the 14 lines on `createSubscriptionHub` went, since the
  architecture tells them, and the comment on the empty store, told in three places, stayed at `startCommandSide` alone,
  whose caller has to meet it. `folded`, which needed a comment, became `appliedCount`.
- **Comments are done before the documents,** since what the documents lose has to be readable in the code first.
- **Tags that tools read stay:** `@scope` and `@deprecated`.
- **Finished plans stay as they are,** as they are logs.

## Steps

1. [x] `@/command` and `@/query`
2. [x] `@/shared` and `develop`
3. [x] `@/core` and `@/server`
4. [x] `@/worker`
5. [x] `@/web`, the larger half, by folder
6. [x] `@/eslint-plugin-jsx-class`, which needed no change
7. [x] `Glossary.md`: definitions only; the rows whose cells do not match their columns are fixed
8. [x] `requirements.md`: what is built goes, and its reasons to the architecture where they are missing there
9. [x] `ARCHITECTURE.md`, from overview to details:
   - The overview comes first and tells the design at a glance: the principles of the application and the decisions they
     lead to, the flow of data, and how the packages relate and share out responsibility.
   - The details follow, each section with its flow and reasons. The table of modules goes, as the code tells it, and the
     commands of development stay in `Readme.md` alone.
   - A section of its own shows the architecture where the application is deployed, stated as it is designed. What is not
     done yet is in `TODO.md` or a plan, never here.

Each step is a commit of its own.

## Checks

- A step on comments changes nothing but comments and names: the code without its comments is compared with that before,
  and every difference is a rename made on purpose.
- `pnpm lint` and `pnpm test` pass after each step, and `pnpm test:e2e` after those on `@/worker` and `@/web`.
- No link between documents is broken.
