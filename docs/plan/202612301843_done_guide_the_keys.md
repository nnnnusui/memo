# Guide the key bindings

## Intent

Show which keys and presses do something right now, collected from where the focus and the pointer are, so that a guide is drawn by itself wherever a binding is declared. It takes up the task that [Layer the focus](202612301522_done_layer_the_focus.md) left, and begins with Ctrl+., Tab, Shift+Tab and what a text offers while it is edited.

## Decisions

- **The page is asked, rather than a registry kept.** To collect, an event of our own is sent from the element with the focus, one for each key, and each binding on its way adds its guide. The event passes the same listeners in the same phases as the key would, so the browser itself decides what is reached: nesting and `stopPropagation` need no second implementation.
- **A binding is declared once, for what it does and for its guide.** `bindKeys` listens for the key and for the question with one condition. A binding that acts stops both, so that the guide of what it hides does not show. One that only tells what the browser does by itself, such as Tab, stops neither.
- **The physical focus is where the event starts, and the logical focus is what a condition reads.** What belongs to an element is bound to it. What depends on the part that holds the focus, such as Ctrl+. from inside a toolbar, is bound to the window and asks the focus tree.
- **The pointer is asked in the same way,** from the element under it and for presses only, as keys go to the focus wherever the pointer is.
- **A context holds what was collected,** and is asked again, at most once a frame, as the focus, the selection, the pointer or a signal that a condition read changes.
- **The list of guides always shows,** at the bottom right of the memo, where it can stay without being noisy. It may cover the ends of lines in a narrow window, so half a page of space is kept after the memo for them to scroll clear of it.
- **Holding Ctrl has the key fade in at the toolbar that Ctrl+. leads into next,** swaying, after a moment, so that a quick Ctrl+C shows nothing.
- **A handler that stops a key without `bindKeys` is not seen.** Sending a real key event to find out would carry out what it does. Such a handler moves to `bindKeys` once its key is guided.

## Steps

1. [x] `bindKeys` and the collecting, with the context.
2. [x] The keys of the focus and those of a text, declared by `bindKeys`.
3. [x] The list of guides, and the key at the toolbar while Ctrl is held.
4. [x] The tests in the browser.
5. [x] The glossary, the architecture and the TODO.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| 1 | Collect from an element nested in others that bind the same key, one of which stops it | Only what the key would reach is told, from the capture phase to the outermost | Passed |
| 2 | Hold Ctrl in a text, then press Ctrl and another key quickly | The key fades in at the toolbar, and does not for the quick press | Passed |
| 3 | Put the caret in a text, and go on into a toolbar by Ctrl+. | The guides change from those of the text to those that lead back | Passed |
| 4 | Point at a text that is not edited, then at one that is | The press that edits it is told, then no longer | Passed |
| 5 | Put the caret in an empty text that Backspace removes | Backspace is told | Passed |
| 6 | Go into a toolbar by Ctrl+. | The arrow keys along it, and the keys that act on the item chosen, are told | Passed |
| 7 | Scroll a text longer than the page to its end | Its end is clear of the list | Passed |
