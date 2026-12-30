# Layer the focus

## Intent

Split what handles the focus into layers that each part can share, and show in the rails and the toolbars where in the sections the focus is. This goes on from [Reach the popovers from the keyboard](202612301400_done_reach_popovers_by_keyboard.md).

## Decisions

- **Moving by the arrow keys is a headless component, `RovingFocus`.** Its root is the one stop of Tab, and hears the keys; which item is active is virtual (`aria-activedescendant`), so that leaving the group is leaving the root. The toolbars, the actions on a rejected edit and the buttons that add at the end of a body are made of it.
- **What leads into the popovers and back stays apart,** as it serves those without a group too.
- **A section has the focus while anything in it does.** The rail of the nearest section is blue, and those of the sections around it are white.
- **Ctrl+. goes from the inside out:** the toolbar of a selection, that of the text, that of its section, then those of the sections around it. The focus being in one of them closes none of the others, as the text that it came from still holds them.
- **Only the toolbar of the nearest section shows,** at the right, apart from that of the text. Those of the sections around it are there but transparent until the focus is in them, as each level would add one more over the text.
- **A rail is no stop of Tab,** and is still selected by a press. A removed block of a diff stays one, as nothing else in it leads to its toolbar.
- **The rails pile up from the text to the left,** by how many are nested inside rather than by how deep a section is, so that the innermost is always beside the text.

## Steps

1. [x] `RovingFocus`, and the parts made of it.
2. [x] The sections in the focus tree: the rails, the toolbars and their order.
3. [x] The rails from right to left.
4. [x] The glossary and the architecture.
5. [ ] **Critical:** candidates that show the key in a toolbar, for the user to choose from before they are committed.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| 1 | Press Ctrl+. in a text, the arrow keys, then Escape, Tab or Shift+Tab | The toolbar is one stop of Tab, the arrow keys choose its active item, and the caret is back where it was | Passed |
| 2 | Press Ctrl+. repeatedly from a selection, and from a text in a section that is in another | The toolbars of the selection, the text, its section and the one around it get the focus in turn | Passed |
| 3 | Focus a text in a section that is in another | The rail of the nearest is blue, that of the outer white, and only the toolbar of the nearest shows | Passed |
| 4 | Nest a section, beside one that is not nested | The innermost rails line up beside the text, and the outer one is to their left | Passed |
| 5 | Go past a section by Tab | No rail is a stop, and the buttons at the end of a body are one | Passed |
| 6 | Press a rail | Its section is selected | Passed |
| 7 | Hide a section of a past body, and compare the rails of what an entry added | The rail covers nothing, and those of a block and a section line up | Passed |
| 8 | Type in a text, then press another at once | The focus and the caret are in the one pressed | Passed |

## Pending Checks

- How a toolbar shows that Ctrl+. leads into it.
