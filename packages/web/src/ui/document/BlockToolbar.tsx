import type { JSX } from "@solidjs/web";
import { createEffect, createMemo, createSignal, untrack, type ParentProps } from "solid-js";

import { placeAboveBefore, placeAboveStart, withEdges } from "@/web/fn/place";
import { createFocusScope, FocusScopeProvider, useFocusTree } from "@/web/ui/focus";
import { bindKeys, type KeyBinding } from "@/web/ui/keyGuide";
import { NextKeyHint } from "@/web/ui/NextKeyHint";
import { Popover, type Placer } from "@/web/ui/popover";
import { Polymorphic, PolymorphicAs } from "@/web/ui/render/Polymorphic";
import { RovingFocus } from "@/web/ui/rovingFocus";
import { StyleBlockBar } from "@/web/ui/style/StyleBlockBar";
import { StyleFocusedGroup } from "@/web/ui/style/StyleFocusedGroup";

import { gutterOf, railEndOf } from "./Rails";

/** Apart from each other, also where a section starts with the text: left of the rail for a section, and at the text for a block. */
const placerOf = (block: HTMLElement, section: boolean): Placer => (anchor, size, viewport, options) => {
  if (section) return placeAboveBefore(railEndOf(block) ?? anchor.right, anchor, size, viewport, options);
  return placeAboveStart(withEdges(anchor, { left: anchor.left + gutterOf(block) }), size, viewport, options);
};

/**
 * The toolbar is open while the block holds the focus, which one in a popover of it, or of a section around it, still
 * does. That of a section is transparent while a section in it is nearer to the focus, so that each
 * level does not add one over the text. Pressing in a toolbar keeps the focus and the caret where they are.
 * @example
 *   <BlockToolbar enabled actions={<button type="button">見出し</button>}><TextChunkView ... /></BlockToolbar>
 */
export const BlockToolbar = (p: ParentProps<{
  actions: JSX.Element;
  /** Whether the toolbar may show, such as while the body is written. */
  enabled: boolean;
  /** For a block with nothing of its own to focus: by a press alone, or as a stop of Tab too. */
  focusable?: "press" | "tab" | undefined;
  /** Whether it is a section, which holds blocks. */
  section?: boolean;
  /** What keys do in the block, and in its toolbar alike. */
  keys?: readonly KeyBinding[];
  as?: PolymorphicAs;
  class?: string;
}> & Record<`data-${string}`, string | number | undefined>) => {
  const [anchor, setAnchor] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  const [toolbar, setToolbar] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  for (const element of [anchor, toolbar]) {
    createEffect(() => ({ target: element(), keys: p.keys }), ({ target, keys }) => (target && keys ? bindKeys(target, keys) : undefined));
  }
  const focus = useFocusTree();
  const scope = createFocusScope(untrack(() => p.section) ? "container" : "region", anchor);
  const focused = () => focus.holds(scope);
  /** By Escape, until the focus leaves the block. */
  const [dismissed, setDismissed] = createSignal(false, { ownedWrite: true });
  createEffect(focused, (now) => {
    if (!now) setDismissed(false);
  });
  const placer = createMemo(() => {
    const block = anchor();
    return block ? placerOf(block, p.section === true) : placeAboveStart;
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
        <Polymorphic {...dataProps()}
          as={PolymorphicAs.flatten("div", p.as)}
          ref={(element: HTMLElement) => setAnchor(() => element)}
          class={p.class}
          tabindex={p.focusable && (p.focusable === "tab" ? 0 : -1)}
        >
          {p.children}
        </Polymorphic>
        <RovingFocus
          class="data-[outer]:pointer-events-none data-[outer]:opacity-0"
          as={[StyleBlockBar, StyleFocusedGroup, Popover.Content]}
          data-outer={p.section && focus.container() !== scope ? "" : undefined}
          anchor={anchor()}
          place={placer()}
          gap={4}
          takeFocus={false}
          onElement={(element: HTMLElement) => setToolbar(() => element)}
          closeOnPress={false}
          role="toolbar"
          aria-label={p.section ? "セクションの操作" : "ブロックの操作"}
          // Pressing an action keeps the focus and the caret in the block, as the toolbar on a selection does.
          onMouseDown={(event: MouseEvent) => event.preventDefault()}
        >
          {p.actions}
          <NextKeyHint />
        </RovingFocus>
      </Popover>
    </FocusScopeProvider>
  );
};
