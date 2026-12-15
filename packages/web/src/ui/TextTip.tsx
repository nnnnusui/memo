import type { JSX } from "@solidjs/web";
import { createSignal, onCleanup, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";

import { Popover } from "./popover";

/** How long the tooltip stays after the pointer leaves the text or the tooltip, so that it can move between them. */
const leaveDelayMs = 150;

/**
 * A span of text showing `tip` in a tooltip next to it, outside any scrolled or clipped container: while the text or
 * the tooltip is hovered, or until a press outside or Escape once the text is clicked (or Enter or Space on it). A
 * click that ends selecting text does not pin it. The tooltip can hold buttons and selectable text.
 *
 * With `pinnable={false}`, as in text being edited where a click places the caret and keys edit, the text shows the
 * tooltip only while hovered, and takes no focus, clicks or keys of its own.
 * @example
 * ```tsx
 * <TextTip tip={<p>Building state from a sequence of events.</p>}>Event Sourcing</TextTip>
 * ```
 */
export const TextTip = (p: ParentProps<{ tip: JSX.Element; class?: string; pinnable?: boolean }>) => {
  const pinnable = () => p.pinnable ?? true;
  const [pinned, setPinned] = createSignal(false, { ownedWrite: true });
  const [hovered, setHovered] = createSignal(false, { ownedWrite: true });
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
  // Showing the dialog may take the focus, so focus alone does not open it.
  const toggle = () => setPinned(!pinned());

  return (
    <Popover
      open={pinned() || hovered()}
      onOpenChange={(opened) => {
        // Closed by a press outside or Escape.
        if (opened) return;
        clearTimeout(leaveTimer);
        setPinned(false);
        setHovered(false);
      }}
    >
      <span
        ref={(element: HTMLElement) => {
          setAnchor(() => element);
        }}
        class={cn(pinnable() && "cursor-help", p.class)}
        tabindex={pinnable() ? 0 : undefined}
        aria-expanded={pinned() || hovered() ? "true" : "false"}
        data-pinned={pinned() || undefined}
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
      <Popover.Content class="max-w-80 cursor-text select-text rounded border border-main/30 bg-base px-2 py-1 text-sm text-main shadow-xl"
        anchor={anchor()}
        gap={6}
        role="tooltip"
        onPointerEnter={enter}
        onPointerLeave={leave}
      >
        <Popover.Arrow class={cn(
          "bg-base data-[side=bottom]:border-l data-[side=bottom]:border-t data-[side=top]:border-r",
          "data-[side=top]:border-b border-main/30",
        )} />
        {p.tip}
      </Popover.Content>
    </Popover>
  );
};
