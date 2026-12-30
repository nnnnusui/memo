# Add Storybook

## Intent

Show the parts of the web side by side, apart from a server and a session, so that their looks can be compared and decided on. The first are those that the next design in the [TODO](../TODO.md) is about: the ways a text shows a removal, and the looks of the popovers.

## Decisions

- **Storybook has a package of its own, `packages/_storybook`,** as in `legacity_util`, so that neither the root nor `@/web` installs it. Its name begins with `_` as that of the other package that is a tool.
- **A story is beside the component it shows,** in `packages/web/src`, and is linted there. It is type-checked in `packages/_storybook`, where the types of Storybook are.
- **Storybook 11, whose framework for Solid compiles for Solid 2,** where `legacity_util` had to replace the plugin of version 10. The addons are those for documents, accessibility and tests; that of Chromatic is left out, as it is for a service that is not used.
- **The stories have the styles of the web itself,** by importing its `App.css`.
- **Every story is a test too,** which fails when it cannot be drawn or its `play` fails. They run by a command of their own, as the other browser tests do, since `pnpm test` needs no browser.
- **What is compared is in one story,** with every popover open at once, as a popover closes on a press elsewhere and so could not be compared by hand.
- **Playwright is the version of the dev container,** which has the browser of that version only.

## Out of Scope

- Stories of the parts that need a client session, such as a removed block of a past body.
- Deciding the designs that are compared.

## Steps

1. [x] The package `packages/_storybook`, its commands at the root, and the port of the dev container.
2. [x] The story of the ways a text shows a removal.
3. [x] The story of the looks of the popovers.
4. [x] The Readme, the architecture and the TODO.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | `pnpm storybook`, then open every entry of the index in a browser | Each is drawn, with no error in the console | Pass (steps 1 to 3) |
| T2 | `pnpm --filter @/storybook build` | It is built | Pass (steps 1 to 3) |
| T3 | Look at the story of the removals | A removal is shown while pending, as rejected and of a diff, with the styles of the web | Pass (step 2) |
| T4 | Look at the story of the popovers | All are open at once, each beside its text | Pass (step 3) |
| T5 | `pnpm test:storybook` | Every story passes; one that throws as it is drawn fails | Pass (step 3, 2 stories; it failed while a story had no `EditMode` around it) |
| T6 | `pnpm lint`, `pnpm test`, `pnpm test:e2e`, the build of `@/web` | All pass, and the build has no story in it | Pass (step 4, 514 specs and 73 browser tests) |

## Pending Checks

None.
