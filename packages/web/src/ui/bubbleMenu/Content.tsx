import { createMemo, omit, Show, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { placeAboveEnd } from "@/web/fn/place";
import { Popover, type PopoverAnchor } from "@/web/ui/popover";

import { useBubbleMenu } from "./Root";

/** The last line of `range`, which a menu at the end of a selection is placed against. */
const lastLineOf = (range: Range): DOMRect => {
  const rects = range.getClientRects();
  return rects[rects.length - 1] ?? range.getBoundingClientRect();
};

/**
 * The menu: a toolbar rendered in a portal while there is a selection, above the end of its last line (below that line
 * when there is no room above), and kept in the viewport. Pressing in it keeps the selection. Escape and a press
 * outside it close it. Styled by `class`; `data-side` is its side of the line.
 */
export const Content = (p: ParentProps<{ class?: string; "aria-label": string; gap?: number }>) => {
  const wrappedProps = omit(p, "class", "children", "gap");
  const menu = useBubbleMenu();
  const anchor = createMemo((): PopoverAnchor | undefined => {
    const range = menu.selection?.range;
    if (!range) return undefined;
    return { getBoundingClientRect: () => lastLineOf(range), contains: (node) => range.intersectsNode(node) };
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
