import type { JSX } from "@solidjs/web";
import { createSignal, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { placeAboveStart } from "@/web/fn/place";
import { Popover } from "@/web/ui/popover";

/** The attribute that marks the element of a block, so that a block inside another is told from it. */
const blockAttribute = "data-block";

/** Whether `target` is in `block` itself, rather than in a block inside it, such as a block of an embedded section. */
const inOwnBlock = (block: HTMLElement, target: EventTarget | null): boolean =>
  target instanceof Element && target.closest(`[${blockAttribute}]`) === block;

/**
 * A block of a body, with `actions` in a toolbar floated over its top left corner, placed as the toolbar on a
 * selection and the tooltips of marks are, by `Popover`. The toolbar shows while the block itself holds the focus, not
 * while a block inside it does, so that one toolbar shows at a time. Pressing in it keeps the focus and the caret where
 * they are. A block with nothing of its own to focus, such as an embed, is made `focusable`, so that it can hold the
 * focus itself. `onFocusOut` is called when the focus leaves the block for somewhere outside it.
 * @example
 *   <BlockToolbar actions={<button type="button">見出し</button>}><TextChunkView ... /></BlockToolbar>
 */
export const BlockToolbar = (p: ParentProps<{
  actions: JSX.Element;
  /** Whether the toolbar may show, such as while the body is written. */
  enabled: boolean;
  focusable?: boolean;
  class?: string;
  onFocusOut?: () => void;
}> & Record<`data-${string}`, string | number | undefined>) => {
  const [focused, setFocused] = createSignal(false, { ownedWrite: true });
  const [anchor, setAnchor] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  const dataProps = () => Object.fromEntries(Object.entries(p).filter(([key]) => key.startsWith("data-")));

  return (
    <Popover
      open={p.enabled && focused()}
      onOpenChange={(opened) => {
        if (!opened) setFocused(false);
      }}
    >
      <div {...dataProps()}
        ref={(element: HTMLElement) => setAnchor(() => element)}
        class={p.class}
        tabindex={p.focusable ? 0 : undefined}
        {...{ [blockAttribute]: "" }}
        onFocusIn={(event: FocusEvent) => {
          const block = anchor();
          if (block) setFocused(inOwnBlock(block, event.target));
        }}
        onFocusOut={(event: FocusEvent) => {
          const next = event.relatedTarget;
          const block = anchor();
          if (next instanceof Node && block?.contains(next)) return;
          setFocused(false);
          p.onFocusOut?.();
        }}
      >
        {p.children}
      </div>
      <Popover.Content
        class={cn(
          "p-0.5 bg-base shadow-lg shadow-black/50 border border-main/30 rounded-lg",
          "flex items-center gap-0.5",
          "font-normal text-xs text-main",
        )}
        anchor={anchor()}
        place={placeAboveStart}
        gap={4}
        takeFocus={false}
        role="toolbar"
        aria-label="ブロックの操作"
        // Pressing an action keeps the focus and the caret in the block, as the toolbar on a selection does.
        onMouseDown={(event: MouseEvent) => event.preventDefault()}
      >
        {p.actions}
      </Popover.Content>
    </Popover>
  );
};
