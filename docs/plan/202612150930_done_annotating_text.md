# Annotating Text

Implement the learning notes use cases of `docs/requirements.md` in the web prototype: a selected span is linked to an existing concept, a new concept, or a memo, and a concept is shown as a tooltip and as a detail view. An entity's details become a document linked by `describedBy`, created together with the entity, in place of `Entity.note`.

## Steps

- [x] Domain: remove `note` and `setNote` from the entity aggregate.
- [x] Take the popover from legacity_util `shared-web` (`components/ui/Popover`, `fn/place.ts` with its spec, `type/struct/Size.ts`), and make a tooltip for a span of text from its `InfoTip`.
- [x] Concept lookups and commands (`@/web/notes`): the details of an entity, its summary as the first characters of the details, candidates for a span by label and alias, the mentions of an entity, and the commands of each annotating flow.
- [x] UI: an annotate panel for the selection (link to a candidate, optionally adding the span as an alias; a new concept; a memo), tooltips on annotated spans, a detail view with label, aliases, editable details, mentions and related entities, and a list of concepts that opens it. The details are edited and annotated like the main section.
- [x] Seed: give the sample term details.
- [x] Tests and documents: unit tests of the lookups and commands, e2e tests of the flows, and the architecture document, the TODO and the requirements.

## Decisions Made in This Plan

- Taken from `shared-web` at commit `bee9a09`. Left out: `nuiPortal`, which is specific to FiveM NUI and absent outside it; `Popover.Trigger` and `Popover.Close`, which need `Button` and are not used; and `Polymorphic` in `Popover.Arrow`, which needs utility types this repository does not have, so the arrow is a plain `div`.
- A new entity is created with its details in one batch from the client: the entity, a document titled with the label, its first section, and the `describedBy` link. Only the creating client creates them, so no two clients race to create the details.
- A memo is an entity of kind `memo`, labeled with the annotated span; its text is written into its details.
- A summary is the first 80 characters of the visible text of the details, across their sections in order.
- Candidates are entities other than memos whose label or an alias equals the span or contains it, or is contained in it, ignoring case; exact matches first.
- Lookups scan every stream a workspace knows, since the prototype loads them all. Read models replace them later.

## Test Cases

- `pnpm lint` and `pnpm test` pass at the root.
- Unit tests: the summary is cut at 80 characters; candidates match by label and alias, put exact matches first and leave out memos; each flow sends its commands in an order the aggregates accept.
- `e2e/prototype.e2e.ts` in Chromium: hovering the seeded term shows its summary; a span linked to the existing term with a new alias shows the alias in the detail view of the other pane; a new concept and a memo are highlighted in both panes and their tooltips show their details; editing the details in one pane changes the tooltip in the other.

## Results

- `pnpm lint` and `pnpm test` (63 tests) pass; `e2e/prototype.e2e.ts` passes all 8 tests in Chromium, and the page logs no console errors.
- `text-base` is not used for font size in `@/web`: the theme's `--color-base` makes it a text color.
- A tooltip that covers other controls stays open while the pointer is over it, as in `InfoTip`.
