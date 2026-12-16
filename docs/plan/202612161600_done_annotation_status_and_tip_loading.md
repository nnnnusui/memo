# Annotation status and tooltip loading

Show the client's own annotations that are not yet accepted, and those the server rejected, where they are in the text, as text edits already are; and stop the summary tooltip of a referent from showing "詳細はまだありません" for a moment between loading and its details.

## Decisions

- **Flows:** the commands of one annotation, such as creating a comment with its details and the link from the span, are submitted as one flow, sharing a correlation ID. Resending a rejection of a flow resends every rejected command of that flow, in the order they were sent, and discarding one discards them all, since a link to a referent whose creation was rejected would only be rejected again.
- **Pending annotation:** a link from text whose creation is pending is shown as a mark as soon as it is submitted, before the server lists it on the section: the dotted underline of pending text on a fainter mark. Its tooltip says it is being sent.
- **Rejected annotation:** a rejected link from text is shown as a mark from the payload of its command, with a wavy underline in the warning color. Its tooltip gives the reason and the resend and discard buttons, the same icons as for a rejected edit.
- **Tooltip loading:** the summary is known only once the details' document and all its sections have arrived, and until then it is pending: an async memo read under `<Loading>`, whose fallback is "読み込み中…". "詳細はまだありません" is shown only for details that are known to be empty.

## Steps

1. Tooltip loading: `useDetails` knows the details once their sections have arrived; the summary is read under `<Loading>`; e2e.
2. `ClientSession`: `submitFlow`, flows in rejections, `resend` and `discard` of a whole flow, and the pending commands; specs.
3. Annotation status: marks with their status, pending and rejected link creations of the section, their style, and their tooltips; e2e.
4. Docs: ARCHITECTURE.md and Glossary.md.
