# Show rejected operations at their buttons and as toasts

A command the server rejects shows now only for text edits and annotations; any other, such as 「関係として使う」, is rolled back without a word. The session tells its listeners of each rejection, so every one is shown as a toast at the edge of the screen, and a button that sent an operation shows its status until it is accepted, or sent again or discarded.

```text
ClientSession ──onRejected(rejection)──▶ ClientPane ──show──▶ ToastProvider (App) ──▶ toast region, bottom right
     ▲ statusOf(id)
ActionButton (pending / rejected, with the reason and 再送・取り消し)
```

## Decisions

- **Where the notice comes from:** `ClientSession.onRejected(listener)` calls the listener once per newly rejected command, the place that sends and answers commands. A pane listens to its own session; the toasts are rendered once for the page by a `ToastProvider` in `App`, at the bottom right, each naming its client, as the panes share one screen.
- **One toast per operation:** the rejections of one flow, such as the commands of one annotation, make one toast, for the first of them, which tells why the flow failed (`rejectionOf`).
- **Toast:** the client, what was rejected, the reason (`describeRejection`), and while it is still rejected, 再送 and 取り消し. It closes by its button, or by itself after 8 s unless hovered.
- **Status of an operation:** `submit` returns the command's ID, as `submitFlow` returns the flow's. `ClientSession.statusOf(id)`, of either, gives `pending` while a command of it is on its way, `rejected` with the rejection while one is rejected, and `done` otherwise.
- **Buttons:** `ActionButton` sends its operation and shows its last one: dimmed while pending; in the warning color while rejected, with the reason and 再送 and 取り消し beside it. It is used for the buttons whose effect shows nowhere else: promoting a referent, marking and unmarking a relation, the properties of a relation, and adding, changing and removing a relation. Text edits and annotations keep their own display in the text.

## Steps

1. **Session:**
   - `submit` returns the command ID.
   - Add `statusOf` and `onRejected`.
   - Add specs.
2. **Toasts:**
   - Add `ui/toast` with `ToastProvider`, `useToasts`, and the region in `App`.
   - Add `describeOperation`, which names a command in Japanese, such as `referent.markAsRelation` as 関係として使う.
   - `ClientPane` shows a toast for each rejected operation.
3. **Buttons:** add `ActionButton`, and use it for the buttons above.
4. **Tests and docs:**
   - e2e: a commenter's 「関係として使う」 shows as rejected at the button and in a toast, and succeeds when sent again once the role allows it.
   - Update `docs/ARCHITECTURE.md` and `docs/Glossary.md`.
