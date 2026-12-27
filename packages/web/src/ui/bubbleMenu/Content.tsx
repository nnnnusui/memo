import { createMemo, omit, Show, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { placeAboveEnd } from "@/web/fn/place";
import { Popover, type PopoverAnchor } from "@/web/ui/popover";

import { useBubbleMenu } from "./Root";

/**
 * The box of `range` with its right edge where the range ends, at the right of its last line box, so that a box
 * centered on its right edge is over the end of the selection, and above all of its lines.
 */
const endingBox = (range: Range): DOMRect => {
  const box = range.getBoundingClientRect();
  const last = [...range.getClientRects()].filter((rect) => rect.width > 0).at(-1);
  const end = last ? Math.max(box.left, last.right) : box.right;
  return DOMRect.fromRect({ x: box.left, y: box.top, width: end - box.left, height: box.height });
};

/**
 * The menu: a toolbar rendered in a portal while there is a selection, above the box of the selection (below it when
 * there is no room above), centered on where the selection ends, and kept in the viewport. Placed above the whole
 * selection rather than its last line, so that it never covers selected text when the selection spans lines. Pressing
 * in it keeps the selection. Escape and a press outside it close it. Styled by `class`; `data-side` is its side of the
 * selection.
 */
export const Content = (p: ParentProps<{ class?: string; "aria-label": string; gap?: number }>) => {
  const wrappedProps = omit(p, "class", "children", "gap");
  const menu = useBubbleMenu();
  const anchor = createMemo((): PopoverAnchor | undefined => {
    const range = menu.selection?.range;
    if (!range) return undefined;
    return { getBoundingClientRect: () => endingBox(range), contains: (node) => range.intersectsNode(node) };
  });

  return (
    <Popover
      open={menu.selection !== undefined}
      onOpenChange={(opened) => {
        if (!opened) menu.close();
      }}
    >
      <Popover.Content {...wrappedProps}
        class={cn("flex items-center", p.class)}
        anchor={anchor()}
        place={placeAboveEnd}
        // Keys keep reaching the target, so the selection can still be deleted or typed over.
        takeFocus={false}
        gap={p.gap ?? 6}
        role="toolbar"
        // Pressing an item would clear the selection before its click.
        onMouseDown={(event) => event.preventDefault()}
      >
        <Show when={menu.selection}>{p.children}</Show>
      </Popover.Content>
    </Popover>
  );
};
