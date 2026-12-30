# Reach the popovers from the keyboard

## Intent

Let what the popovers offer be used without a pointer: the toolbars of a block, of a section and of a selection, and what restores from a diff. They open beside the text while the focus stays in it, and are at the end of the page, so that Tab does not lead to them.

## Decisions

- **Alt+F10 moves the focus into a popover,** as the convention of editors with toolbars. Alt alone opens the menu of browsers on Windows, and is held for other keys.
- **The one opened last comes first, and pressing again goes to the next,** since the toolbars of a selection and of its block are open at once. One with nothing to focus is passed over.
- **Escape brings the focus back and leaves the popover open,** as closing the toolbar of a selection clears the selection. Escape outside closes it as before.
- **The arrow keys move within a toolbar,** as its role promises, besides Tab.
- **One listener serves every popover,** started by the app rather than on import.

## Out of Scope

- What opens by pointing at a text being edited, such as on a rejected edit, whose actions are in its toast too.
- Where the focus goes once restoring takes away what held it.

## Steps

1. [ ] The keys, and a toolbar of a block that stays open while it has the focus.
2. [ ] The browser tests.
3. [ ] The architecture and the TODO.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |

## Pending Checks

None.
