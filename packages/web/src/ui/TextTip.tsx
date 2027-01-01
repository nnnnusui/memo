import type { JSX } from "@solidjs/web";
import { createSignal, onCleanup, Show, useContext, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";

import { createFocusScope, FocusScopeProvider, inPlaceOfCaretAttribute, useFocusTree } from "./focus";
import { NextKeyHint } from "./NextKeyHint";
import { Popover } from "./popover";
import { SummonedTipContext, tipAttribute, tipOfAttribute } from "./SummonedTip";

/** Lets the pointer move between the text and the tooltip. */
const leaveDelayMs = 150;

/**
 * Shows `tip` while the text or the tooltip is hovered, or, once the text is clicked, until a press outside or Escape.
 * It also stays open while the focus is inside it, so that a select or an input in it can be used once the pointer
 * leaves, as it does to a select's options, and while the text around it summons it.
 *
 * `pinnable={false}` is for text being edited, where a click places the caret and keys edit: the text then takes no
 * focus, clicks or keys of its own. `compact` is for a tooltip of icon buttons that fill it.
 * @example
 *   <TextTip tip={<p>Building state from a sequence of events.</p>}>Event Sourcing</TextTip>
 */
export const TextTip = (p: ParentProps<{
  tip: JSX.Element;
  /** Names the tooltip, and has the text around it able to summon it. */
  label?: string;
  /** Tells apart what the tooltips of one text are of, where one shows on several parts of it. */
  of?: string;
  class?: string;
  /** Set as `data-state`, for the `data-[state=…]` variants of `class`. */
  state?: string | undefined;
  pinnable?: boolean;
  compact?: boolean;
}>) => {
  const pinnable = () => p.pinnable ?? true;
  const [pinned, setPinned] = createSignal(false, { ownedWrite: true });
  const [hovered, setHovered] = createSignal(false, { ownedWrite: true });
  const focus = useFocusTree();
  const scope = createFocusScope("group");
  const [anchor, setAnchor] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  const summons = useContext(SummonedTipContext);
  const summoned = () => anchor() !== undefined && summons?.element() === anchor();
  const open = () => pinned() || hovered() || summoned() || focus.within(scope);
  let leaveTimer: ReturnType<typeof setTimeout> | undefined;
  const enter = () => {
    clearTimeout(leaveTimer);
    setHovered(true);
  };
  const leave = () => {
    clearTimeout(leaveTimer);
    leaveTimer = setTimeout(() => setHovered(false), leaveDelayMs);
  };
  onCleanup(() => clearTimeout(leaveTimer));
  const toggle = () => setPinned(!pinned());
  const held = {
    onPointerEnter: enter,
    onPointerLeave: leave,
  };

  return (
    <Popover
      open={open()}
      onOpenChange={(opened) => {
        // Closed by a press outside or Escape.
        if (opened) return;
        clearTimeout(leaveTimer);
        setPinned(false);
        setHovered(false);
        if (summoned()) summons?.dismiss();
      }}
    >
      <span
        ref={(element: HTMLElement) => {
          setAnchor(() => element);
        }}
        class={cn("data-[pinnable]:cursor-help", p.class)}
        {...{ [tipAttribute]: p.label, [tipOfAttribute]: p.of, [inPlaceOfCaretAttribute]: summoned() ? "" : undefined }}
        data-pinnable={pinnable()}
        data-summoned={summoned() ? "" : undefined}
        tabindex={pinnable() ? 0 : undefined}
        aria-expanded={open() ? "true" : "false"}
        data-pinned={pinned()}
        data-state={p.state}
        onPointerEnter={enter}
        onPointerLeave={leave}
        // On click rather than on press, so that a drag that selects text from here does not pin the tooltip.
        onClick={() => {
          if (pinnable() && (document.getSelection()?.isCollapsed ?? true)) toggle();
        }}
        onKeyDown={(event) => {
          if (!pinnable() || (event.key !== "Enter" && event.key !== " ")) return;
          event.preventDefault();
          event.stopPropagation();
          toggle();
        }}
      >
        {p.children}
      </span>
      <FocusScopeProvider scope={scope}>
        <Popover.Content
          class={cn(
            "select-text cursor-text",
            "max-w-80",
            "data-[compact]:p-0 px-2 py-1 bg-base shadow-xl border border-main/30 rounded",
            "data-[compact]:rounded-lg",
            "data-[compact]:overflow-hidden",
            "text-sm text-main",
          )}
          data-compact={p.compact}
          anchor={anchor()}
          gap={p.compact ? 4 : 6}
          takeFocus={false}
          role="tooltip"
          aria-label={p.label}
          {...held}
        >
          <Show when={!p.compact}>
            <Popover.Arrow class={cn(
              "bg-base data-[side=bottom]:border-l data-[side=bottom]:border-t data-[side=top]:border-r",
              "data-[side=top]:border-b border-main/30",
            )} />
            <NextKeyHint />
          </Show>
          {p.tip}
        </Popover.Content>
      </FocusScopeProvider>
    </Popover>
  );
};
