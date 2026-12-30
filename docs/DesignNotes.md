# Design Notes

Thinking behind single design decisions, written down as cases and rules of thumb. **These are not principles:** they are not gathered into a consistent whole, bind no other decision, and may contradict each other. What the application follows now is in the [architecture](ARCHITECTURE.md#web); a note tells how one came to it, for whoever weighs a similar case.

## How Much a Popover May Stand Out

2026-12-30. The case: whether the popover on a removal of a diff, or on a rejected edit, has inverted colors as the toolbar on a selection does. Only the selection's has them.

- **What is highlighted already lets one expect an action.** A removal of a diff and a rejected edit are styled before the pointer reaches them, so that something can be done there comes as no surprise. A popover that inverts its colors on top of that is in the way.
- **Pointing is often not meant.** The pointer passes over text on its way elsewhere, so what opens by that alone should be quiet.
- **Selecting is a clear choice of a target.** Who selects a range is about to edit it, and is offered actions that are not there otherwise. That is worth stating plainly, which the inverted colors do.

Seen this way, how much a popover stands out follows from how clearly the user asked for it and how little they could expect it, rather than from what it acts on.

## The Color of a Button and of What It Acts On

2026-12-30. The case: whether a rejected removal, a gray text with a red line through it, needs more to differ from a removal being sent, whose line is gray. It stays as it is.

- **A button has the color of what it takes effect on,** as the red one that sends a rejected edit again has that of the red line. The style thus tells what the action is about, and needs no further mark.
