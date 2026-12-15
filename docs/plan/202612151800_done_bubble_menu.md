# Bubble Menu

Replace `SelectionMenu` with `BubbleMenu`, a headless compound component: an element given `as={[BubbleMenu.Target, "p"]}` opens a floating row of icon buttons at the top right of the text selected in it. It follows the shape of `Popover` and `Help` in shared-web, so it composes with other components through `as`.

```tsx
<BubbleMenu>
  <Polymorphic as={[BubbleMenu.Target, "p"]}>{text}</Polymorphic>
  <BubbleMenu.Content aria-label="選択範囲の操作">
    <BubbleMenu.Item aria-label="注釈を付ける" onApply={(selection) => annotate(selection)}>
      <Icon icon="mdi:comment-plus-outline" />
    </BubbleMenu.Item>
  </BubbleMenu.Content>
</BubbleMenu>
```

| Part | Role |
| --- | --- |
| `BubbleMenu` | Holds the current selection; renders no element of its own |
| `BubbleMenu.Target` | The element whose selected text opens the menu |
| `BubbleMenu.Content` | The floating toolbar, rendered in a portal while there is a selection, at its top right |
| `BubbleMenu.Item` | A button of the toolbar; pressing it keeps the selection, then `onApply` gets the selection and the menu closes |
| `useBubbleMenu()` | The selection and `close`, for parts inside the menu |

## Steps

- [x] Take `Override` from shared, and `Polymorphic`, `Button` and `chainDomEventHandler` from shared-web.
- [x] Placement at the top right of a box (`placeAboveEnd`), with its spec, and a `place` prop on `Popover.Content` to choose how the content is placed.
- [x] `BubbleMenu`: Root, Target, Content, Item and `useBubbleMenu`.
- [x] Use it in `AnnotatedText` in place of `SelectionMenu`, which is removed, with a lighter toolbar: no arrow, icon buttons in a row.
- [x] Tests and documents: the e2e tests of the selection menu also check that it opens above the end of the selection; the architecture document.

## Decisions Made in This Plan

- The root renders no element, as `Popover` does; the element that reacts to a selection is `BubbleMenu.Target`, so the menu and the targets can sit anywhere inside the root, and the menu is never part of a target's text.
- A selection is given as the DOM range, its text, and its code point offsets in the text of the target it is in. Mapping offsets to characters of the domain stays with the user, such as `AnnotatedText`.
- A selection that starts and ends in different targets, or outside every target, opens nothing.
- The menu opens once the pointer or a key is released, not while a selection is dragged, and closes when the selection is cleared or leaves the targets, on Escape, and on a press outside it.
- The menu is placed against the box of the whole selection: above it, their right edges aligned; below it when there is no room above. Placing it against the last line, as first planned, covered the selected text of the line above when the selection spanned lines. A range is not an element, so only scrolls and resizes move the menu.
- `BubbleMenu.Item` is a `Button`, so Enter and Space apply it as a click does.

## Test Cases

- `pnpm lint` and `pnpm test` pass at the root.
- `place.spec.ts`: `placeAboveEnd` places above the box with right edges aligned, falls back below, and stays in the viewport.
- `e2e/prototype.e2e.ts` in Chromium: dragging over text in the view opens the menu above the selection, its right edge at the selection's, its button annotates the selection, and clearing the selection closes the menu; the earlier tests still pass.

## Results

- `pnpm lint` and `pnpm test` (71 tests) pass; `e2e/prototype.e2e.ts` passes all 10 tests in Chromium, and the page logs no console errors.
- Screenshots of a one-line and a two-line selection show the menu at their top right without covering selected text.
