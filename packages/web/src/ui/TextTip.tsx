import type { JSX } from "@solidjs/web";
import { createSignal, onCleanup, Show, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { placeAboveEnd } from "@/web/fn/place";

import { Popover } from "./popover";
import { contentToolbarClass } from "./toolbarClass";

/** Lets the pointer move between the text and the tooltip. */
const leaveDelayMs = 150;

/**
 * Shows `tip` while the text or the tooltip is hovered, or, once the text is clicked, until a press outside or Escape.
 * It also stays open while the focus is inside it, so that a select or an input in it can be used once the pointer
 * leaves, as it does to a select's options.
 *
 * `pinnable={false}` is for text being edited, where a click places the caret and keys edit: the text then takes no
 * focus, clicks or keys of its own. `compact` is for a tooltip of icon buttons that fill it. `toolbar`, by the name it is
 * given, is for actions on the text itself, and looks as the one on a selection does.
 * @example
 *   <TextTip tip={<p>Building state from a sequence of events.</p>}>Event Sourcing</TextTip>
 */
export const TextTip = (p: ParentProps<{
  tip: JSX.Element;
  class?: string;
  /** Set as `data-state`, for the `data-[state=…]` variants of `class`. */
  state?: string | undefined;
  pinnable?: boolean;
  compact?: boolean;
  toolbar?: string;
}>) => {
  const pinnable = () => p.pinnable ?? true;
  const [pinned, setPinned] = createSignal(false, { ownedWrite: true });
  const [hovered, setHovered] = createSignal(false, { ownedWrite: true });
  const [focused, setFocused] = createSignal(false, { ownedWrite: true });
  const open = () => pinned() || hovered() || focused();
  const [anchor, setAnchor] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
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
  /** Keep what is shown open while it is in use. */
  const held = {
    onPointerEnter: enter,
    onPointerLeave: leave,
    onFocusIn: () => setFocused(true),
    onFocusOut: (event: FocusEvent) => {
      const next = event.relatedTarget;
      if (!(next instanceof Node && event.currentTarget instanceof Node && event.currentTarget.contains(next))) setFocused(false);
    },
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
        setFocused(false);
      }}
    >
      <span
        ref={(element: HTMLElement) => {
          setAnchor(() => element);
        }}
        class={cn("data-[pinnable]:cursor-help", p.class)}
        data-pinnable={pinnable()}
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
      <Show when={p.toolbar}
        fallback={(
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
            {...held}
          >
            <Show when={!p.compact}>
              <Popover.Arrow class={cn(
                "bg-base data-[side=bottom]:border-l data-[side=bottom]:border-t data-[side=top]:border-r",
                "data-[side=top]:border-b border-main/30",
              )} />
            </Show>
            {p.tip}
          </Popover.Content>
        )}
      >
        {(label) => (
          <Popover.Content class={contentToolbarClass}
            anchor={anchor()}
            place={placeAboveEnd}
            gap={6}
            takeFocus={false}
            role="toolbar"
            aria-label={label()}
            {...held}
          >
            {p.tip}
          </Popover.Content>
        )}
      </Show>
    </Popover>
  );
};
