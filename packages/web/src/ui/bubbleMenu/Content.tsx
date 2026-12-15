import { createMemo, omit, Show, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { placeAboveEnd } from "@/web/fn/place";
import { Popover, type PopoverAnchor } from "@/web/ui/popover";

import { useBubbleMenu } from "./Root";

/**
 * The menu: a toolbar rendered in a portal while there is a selection, at the top right of the box of the selection
 * (below it when there is no room above), and kept in the viewport. Placed against the whole selection rather than its
 * last line, so that it never covers selected text when the selection spans lines. Pressing in it keeps the selection.
 * Escape and a press outside it close it. Styled by `class`; `data-side` is its side of the selection.
 */
export const Content = (p: ParentProps<{ class?: string; "aria-label": string; gap?: number }>) => {
  const wrappedProps = omit(p, "class", "children", "gap");
  const menu = useBubbleMenu();
  const anchor = createMemo((): PopoverAnchor | undefined => {
    const range = menu.selection?.range;
    if (!range) return undefined;
    return { getBoundingClientRect: () => range.getBoundingClientRect(), contains: (node) => range.intersectsNode(node) };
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
