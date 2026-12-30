# Show buttons as icons

## Intent

Make the buttons of the web take less room and attention than the text around them, put the button of the history where
the other panels of the notebook are opened, and name the roles for what they are.

## Decisions

- **A button shows an icon where one tells what it does,** and has its name as a tooltip and for screen readers.
- **Text stays where an icon would mislead or two choices would look alike:** going back to the present, which could
  pass for restoring a past body, the choices for annotating, turning a referent into another kind, signing in and out,
  and the choices of a dialog.
- **The name shows in place of an icon that cannot be loaded,** as the icons come from another site.
- **The history of the memo is opened from the header,** beside the relation map. The history of a section stays in the
  toolbar of the section, and that of details in the detail view.
- **「共有」 becomes 「権限設定」,** the name the panel it opens already has, as it hands out no URL.

## Steps

1. [x] The icon button, with the relation map, the history and the roles in the header.
2. [x] The other buttons.
3. [x] The glossary and the architecture.

## Test Cases

- The history of the memo is opened and closed from the header, and goes on to the memo opened next.
- The roles of a workspace are changed from 「権限設定」 in the header.
- A button whose icon cannot be loaded shows its name.
