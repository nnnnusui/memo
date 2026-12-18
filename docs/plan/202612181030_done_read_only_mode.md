# Read-only mode

## Intent

Let a pane be read without changing it by accident, and let parts of it be edited on their own: some parts, such as
the details of a referent, are read by default and edited only once asked.

## Decisions

- The mode is held by a `ReadOnly` context, taken from legacity_util `shared-web` (`fn/context/ReadOnly.ts`): a
  nested one replaces the outer one.
- Each client pane has its own switch between reading and editing, at the root of its `ReadOnly`; editing by default.
- Read-only hides the means of editing: the text is not editable, the selection menu does not show, and buttons,
  selects and forms that change state are not drawn. Buttons that change state and stay drawn, such as sending a
  rejected operation again, are `ButtonMutation`s (also from `shared-web`), disabled while read-only. Discarding a
  rejected operation drops only the client's own operation, and stays enabled.
- `EditScope` is a part read-only by default, whatever the outer mode, with an icon button that starts and ends
  editing it. Each section of the details of a referent, and the relations of the pair in a tooltip, are such parts.
- A pane whose user holds no role above `viewer` stays read-only: its switch is disabled, and no `EditScope` offers to
  edit.
- The access settings are not content and stay as they are.

## Steps

1. Port `ReadOnly` and `ButtonMutation`; add `EditScope` and a hook for whether the user may write.
2. Put the switch in the pane header; read-only `EditableText` and the hidden controls of the detail view, the
   tooltip, the relation editors and the annotate panel; `ButtonMutation` for the buttons that change state.
3. Wrap the detail sections and the pair relations of a tooltip in `EditScope`.
4. Update the e2e tests that edit those parts, and add tests of the modes.
5. Update `docs/ARCHITECTURE.md` and the Glossary.
