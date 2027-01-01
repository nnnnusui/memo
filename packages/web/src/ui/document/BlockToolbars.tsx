import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, Show, untrack, type ParentProps } from "solid-js";

import { placeAboveBefore, placeAboveStart, placeBelowBefore, placeBelowStart, withEdges } from "@/web/fn/place";
import { ArrowKeyHint } from "@/web/ui/ArrowKeyHint";
import { createFocusScope, FocusScopeProvider, useFocusTree, useBeside } from "@/web/ui/focus";
import { bindKeys, useKeyGuide, type KeyBinding } from "@/web/ui/keyGuide";
import { NextKeyHint } from "@/web/ui/NextKeyHint";
import { Popover, type Placer } from "@/web/ui/popover";
import { Polymorphic, PolymorphicAs } from "@/web/ui/render/Polymorphic";
import { StyleBlockBar } from "@/web/ui/style/StyleBlockBar";
import { StyleFocusedGroup } from "@/web/ui/style/StyleFocusedGroup";
import { Toolbars } from "@/web/ui/toolbars";

import { gutterOf, railEndOf } from "./Rails";

/** Apart from each other, also where a section starts or ends with the text: left of the rail for a section, and at the text for a block. */
const placerOf = (edge: "above" | "below", block: HTMLElement | undefined, section: boolean): Placer => {
  const [start, before] = edge === "above" ? [placeAboveStart, placeAboveBefore] : [placeBelowStart, placeBelowBefore];
  return (anchor, size, viewport, options) => {
    if (!block) return start(anchor, size, viewport, options);
    if (section) return before(railEndOf(block) ?? anchor.right, anchor, size, viewport, options);
    return start(withEdges(anchor, { left: anchor.left + gutterOf(block) }), size, viewport, options);
  };
};

/**
 * The toolbars are open while the block holds the focus, which one in a popover of it, or of a section around it, still
 * does. Those of a section are hidden while a section in it is nearer to the focus, so that each level
 * does not add its own over the text, but for those that Ctrl+. leads to next or came from. Pressing in a toolbar keeps the focus and the caret where they are.
 * @example
 *   <BlockToolbars enabled above={() => <HeadingButton />} below={() => <AddButtons />}><TextChunkView ... /></BlockToolbars>
 */
export const BlockToolbars = (p: ParentProps<{
  /** What acts on the block, or adds before it. */
  above: () => JSX.Element;
  /** What adds after it. */
  below?: (() => JSX.Element) | undefined;
  /** Whether the toolbars may show, such as while the body is written. */
  enabled: boolean;
  /** For a block with nothing of its own to focus: by a press alone, or as a stop of Tab too. */
  focusable?: "press" | "tab" | undefined;
  /** Whether it is a section, which holds blocks. */
  section?: boolean;
  /** Once neither the block nor a toolbar of it, or of a section around it, has the focus any more. */
  onLeave?: () => void;
  /** What keys do in the block, and in its toolbars alike. */
  keys?: readonly KeyBinding[];
  as?: PolymorphicAs;
  class?: string;
  ref?: (element: HTMLElement) => void;
}> & Record<`data-${string}`, string | number | undefined>) => {
  const [anchor, setAnchor] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  createEffect(() => ({ target: anchor(), keys: p.keys }), ({ target, keys }) => (target && keys ? bindKeys(target, keys) : undefined));
  const focus = useFocusTree();
  const scope = createFocusScope(untrack(() => p.section) ? "container" : "region", anchor);
  const focused = () => focus.holds(scope);
  /** By Escape, until the focus leaves the block. */
  const [dismissed, setDismissed] = createSignal(false, { ownedWrite: true });
  createEffect(() => ({ held: focused(), onLeave: p.onLeave }), ({ held, onLeave }, before) => {
    if (held) return;
    setDismissed(false);
    if (before?.held) onLeave?.();
  });
  const keyGuide = useKeyGuide();
  const beside = useBeside(scope);
  const outer = () => p.section && focus.container() !== scope && !beside();
  /** With the focus in either toolbar or on the block itself, as by a press on a rail, and from the moment that Ctrl goes down. */
  const solid = () => (focus.at(scope) || keyGuide?.ctrlDown() || keyGuide?.ctrlHeld() ? "" : undefined);
  const name = () => (p.section ? "セクションの操作" : "ブロックの操作");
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
          ref={(element: HTMLElement) => {
            setAnchor(() => element);
            p.ref?.(element);
          }}
          class={p.class}
          tabindex={p.focusable && (p.focusable === "tab" ? 0 : -1)}
        >
          {p.children}
        </Polymorphic>
        <Toolbars
          class="data-[outer]:pointer-events-none data-[outer]:opacity-0"
          data-outer={outer() ? "" : undefined}
          anchor={anchor()}
          takeFocus={false}
          closeOnPress={false}
          keys={p.keys}
          aria-label={name()}
          // Pressing an action keeps the focus and the caret in the block, as the toolbar on a selection does.
          onMouseDown={(event: MouseEvent) => event.preventDefault()}
        >
          <Toolbars.Bar as={[StyleBlockBar, StyleFocusedGroup]}
            place={placerOf("above", anchor(), p.section === true)}
            gap={4}
            aria-label={name()}
            data-solid={solid()}
          >
            {p.above()}
            <NextKeyHint />
            <ArrowKeyHint />
          </Toolbars.Bar>
          <Show when={p.below !== undefined}>
            <Toolbars.Bar as={[StyleBlockBar, StyleFocusedGroup]}
              place={placerOf("below", anchor(), p.section === true)}
              gap={4}
              aria-label="直後に追加"
              data-solid={solid()}
            >
              {p.below?.()}
              <ArrowKeyHint />
            </Toolbars.Bar>
          </Show>
        </Toolbars>
      </Popover>
    </FocusScopeProvider>
  );
};
