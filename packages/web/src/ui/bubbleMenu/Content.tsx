import { createMemo, omit, Show, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { placeAboveEnd } from "@/web/fn/place";
import { useBeside, useFocusScope, useFocusTree } from "@/web/ui/focus";
import { NextKeyHint } from "@/web/ui/NextKeyHint";
import { Popover, type PopoverAnchor } from "@/web/ui/popover";
import { PolymorphicAs } from "@/web/ui/render/Polymorphic";
import { RovingFocus } from "@/web/ui/rovingFocus";

import { useBubbleMenu } from "./Root";

/**
 * The box of `range`, but with its right edge where the range ends, so that a box centered on that edge is over the end
 * of the selection, and above all of its lines.
 */
const endingBox = (range: Range): DOMRect => {
  const box = range.getBoundingClientRect();
  const last = [...range.getClientRects()].filter((rect) => rect.width > 0).at(-1);
  const end = last ? Math.max(box.left, last.right) : box.right;
  return DOMRect.fromRect({ x: box.left, y: box.top, width: end - box.left, height: box.height });
};

/**
 * Placed above the whole selection rather than its last line, so that it never covers selected text. Pressing in it
 * keeps the selection. Once Ctrl+. has led on from it, to the toolbars around its text, it has `data-faint`, and
 * `data-outer` from the ones after the next on.
 */
export const Content = (p: ParentProps<{ as?: PolymorphicAs; class?: string; "aria-label": string; gap?: number }>) => {
  const wrappedProps = omit(p, "as", "class", "children", "gap");
  const menu = useBubbleMenu();
  const tree = useFocusTree();
  const region = useFocusScope();
  const beside = useBeside(region);
  const passed = () => region !== null && tree.holds(region) && !tree.at(region);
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
      <RovingFocus {...wrappedProps}
        as={PolymorphicAs.flatten(p.as, Popover.Content)}
        class={cn("flex items-center", p.class)}
        anchor={anchor()}
        place={placeAboveEnd}
        // Keys keep reaching the target, so the selection can still be deleted or typed over.
        takeFocus={false}
        gap={p.gap ?? 6}
        role="toolbar"
        data-faint={passed() && beside() ? "" : undefined}
        data-outer={passed() && !beside() ? "" : undefined}
        // Pressing an item would clear the selection before its click.
        onMouseDown={(event: MouseEvent) => event.preventDefault()}
      >
        <Show when={menu.selection}>{p.children}</Show>
        <NextKeyHint />
      </RovingFocus>
    </Popover>
  );
};
