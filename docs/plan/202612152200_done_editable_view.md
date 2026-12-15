# Editable View

Merge the textarea editor into the annotated view: each section is one `contenteditable="plaintext-only"` element that shows the text with its annotations and is edited in place. The draft model stays as it is: while the draft is dirty the browser edits the DOM freely, and on commit the DOM text is diffed against the characters the draft started from.

```text
clean ──input──▶ dirty (the browser owns the DOM) ──commit──▶ commands, then the DOM is rebuilt from the model
  ▲                                                                                │
  └──────────────── selection restored by code point offsets or by CharRef ◀───────┘
```

## Steps

- [x] `BubbleMenu`: also open on a selection change while no pointer is pressed, so that a selection made with the keyboard or restored after a rebuild opens the menu.
- [x] `TextTip`: an option not to pin on click, for text being edited, where a click places the caret.
- [x] DOM text of an editable element (`ui/editable`): reading its text, and converting between code point offsets and DOM points, with `<br>` read as a line break and the trailing line break the browser adds to show an empty last line left out.
- [x] `EditableText` in place of `SectionEditor` and `AnnotatedText`, which are removed: the annotated runs rendered in the editable element, the draft and its commit, the rebuild after a commit or a change from elsewhere with the selection restored, and the bubble menu.
- [x] Tests and documents: the e2e tests drive the editable view instead of the textarea; the architecture document and the TODO.

## Decisions Made in This Plan

- One editable element per section, the unit that orders text edits, so the caret and selections move freely across annotated spans with the browser's own handling.
- The content of the editable element is rendered in its own Solid root, rebuilt after each commit and after changes from elsewhere while it holds the selection: the browser's edits leave nodes Solid does not know of, and disposing the root clears them. A change from elsewhere while the element holds no selection updates the runs in place, so an open tooltip stays open.
- The selection is restored by code point offsets after a commit, since the committed text is the DOM text, and by the characters before it (`CharRef`) after a change from elsewhere, so it stays after the same character.
- A draft is committed when typing pauses, when the element loses focus, when the caret is moved by the pointer or by a navigation key, and never during IME composition. The editor's annotate button goes away: annotating is done from the bubble menu.
- A trailing line break of the model text is rendered with a placeholder `<br>`, as the browser does, so that the empty last line shows.
- The browser's own undo is turned off, as it would replay edits on nodes that were rebuilt; undo through the model is later work.

## Test Cases

- `pnpm lint` and `pnpm test` pass at the root.
- `e2e/prototype.e2e.ts` in Chromium, on the editable view: an edit in one pane shows in the other; the caret stays after the same character when another pane's edit arrives; IME composition is committed only when it ends; an offline pane converges; Enter inserts a line break that reaches the other pane, also at the end of the text; annotating from the bubble menu, the tooltips and the detail view work as before, the details being editable the same way.

## Results

- `pnpm lint` and `pnpm test` (71 tests) pass; `e2e/prototype.e2e.ts` passes all 11 tests in Chromium, repeated runs included, and the page logs no console errors.
- In Chromium, Enter in a plaintext-only element puts `\n` into the text node, and the browser keeps one line break more at the end, a `\n` or a `<br>`, to show an empty last line.
- The runs' root is made under the component's owner with `runWithOwner`, since an effect has no owner in Solid 2, and the selection is restored once the runs are drawn, as `render` inserts them later than it returns.
- A page holds one selection, so the browser test of the caret puts it in the other pane while the edit is on its way there.
- The test of the bubble menu's position waits for its pop-in, which starts a little lower.
