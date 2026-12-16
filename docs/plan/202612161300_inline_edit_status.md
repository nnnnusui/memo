# Inline edit status

Show the state of the client's own text edits where they are in the text: text written but not yet accepted, text removed but not yet accepted, and edits the server rejected. A rejected edit offers a button to send it again and one to discard it, so a user who has been given the role in the meantime can keep what they wrote.

## Decisions

- **Pending:** written text not yet accepted is shown faded with a dotted underline. Removed text not yet accepted is shown struck through, in place, so the reader sees what is about to go.
- **Rejected write:** the text the rejected `writeText` carried is shown struck through in the warning color, where it was written, followed by the resend and discard buttons. Its title is the reason of the rejection.
- **Rejected removal:** the text a rejected `removeRange` meant to remove stays in the text, as it does now, and is outlined in the warning color, followed by the two buttons.
- **Shown, not edited:** what is shown only for status is not part of the text: it cannot be edited or selected, and reading the text and the caret's offset skip it. It is marked `data-status-only` and `contenteditable="false"`.
- **Status from states:** pending text is found by comparing the confirmed and the predicted placement of the section: a character visible in the prediction alone is pending writing, and one visible in the confirmed state alone is pending removal. Rejected edits are placed by the characters their commands name; a write after a character that is not visible goes after the last visible character before it.
- **Resend and discard:** resending submits the same command kind and payload again as a new command, and removes the rejection; discarding removes the rejection. A write that is sent again keeps its piece ID, since a rejected piece was never stored.
- Rejections of other commands, such as a grant, are shown in the pane's header only, as now; the header keeps the counts of pending and rejected commands.

## Steps

1. `ClientSession`: rejections with an ID and their target, `resend(id)`, `discard(id)`, and `confirmed(target)`; specs.
2. The status of a section's text (`web/text/EditStatus`): the pending characters, the removed ones shown in place, and the rejected edits with where they go; specs.
3. `EditableText` and `SectionView`: render the status, skip status-only nodes in `DomText`, and the resend and discard buttons; e2e tests.
4. Docs: ARCHITECTURE.md and Glossary.md.
