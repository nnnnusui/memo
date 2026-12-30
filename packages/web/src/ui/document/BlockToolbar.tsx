import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, type ParentProps } from "solid-js";

import { placeAboveStart } from "@/web/fn/place";
import { createFocusScope, FocusScopeProvider, useFocusTree } from "@/web/ui/focus";
import { Popover } from "@/web/ui/popover";
import { toolbarClass } from "@/web/ui/toolbarClass";

/**
 * The toolbar shows while the block itself holds the focus, or a popover of it does, not while a block inside it does,
 * so that one toolbar shows at a time. Pressing in it keeps the focus and the caret where they are. `focusable` is for a
 * block with nothing of its own to focus, such as an embed.
 * @example
 *   <BlockToolbar enabled actions={<button type="button">見出し</button>}><TextChunkView ... /></BlockToolbar>
 */
export const BlockToolbar = (p: ParentProps<{
  actions: JSX.Element;
  /** Whether the toolbar may show, such as while the body is written. */
  enabled: boolean;
  focusable?: boolean;
  class?: string;
}> & Record<`data-${string}`, string | number | undefined>) => {
  const [anchor, setAnchor] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  const focus = useFocusTree();
  const scope = createFocusScope("region", anchor);
  const focused = () => focus.region() === scope;
  /** By Escape or a press outside, until the focus leaves the block. */
  const [dismissed, setDismissed] = createSignal(false, { ownedWrite: true });
  createEffect(focused, (now) => {
    if (!now) setDismissed(false);
  });
  const dataProps = () => Object.fromEntries(Object.entries(p).filter(([key]) => key.startsWith("data-")));

  return (
    <FocusScopeProvider scope={scope}>
      <Popover
        open={p.enabled && focused() && !dismissed()}
        onOpenChange={(opened) => {
          if (!opened) setDismissed(true);
        }}
      >
        <div {...dataProps()}
          ref={(element: HTMLElement) => setAnchor(() => element)}
          class={p.class}
          tabindex={p.focusable ? 0 : undefined}
        >
          {p.children}
        </div>
        <Popover.Content
          class={toolbarClass}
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
    </FocusScopeProvider>
  );
};
