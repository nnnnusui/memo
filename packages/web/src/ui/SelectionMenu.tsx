import type { JSX } from "@solidjs/web";
import { createSignal, onSettled, Show } from "solid-js";

import { cn } from "@/web/fn/cn";

import { Popover, type PopoverAnchor } from "./popover";

/** A selection in the text of a root element, by code point offsets: `start` inclusive, `end` exclusive. */
export type TextSelection = { start: number; end: number };

/** The code point offset in the text of `root` of a boundary point of a range. */
const offsetIn = (root: HTMLElement, container: Node, offset: number): number => {
  const before = document.createRange();
  before.setStart(root, 0);
  before.setEnd(container, offset);
  return Array.from(before.toString()).length;
};

/** The selection of the document, when it is a non-empty range inside `root`. */
const selectionIn = (root: HTMLElement): { range: Range; selection: TextSelection } | undefined => {
  const selection = document.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return undefined;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return undefined;
  const start = offsetIn(root, range.startContainer, range.startOffset);
  const end = offsetIn(root, range.endContainer, range.endOffset);
  return start < end ? { range, selection: { start, end } } : undefined;
};

/**
 * A menu of actions on the text selected in `root`, shown next to the selection once the pointer or a key is released,
 * like the share buttons of text sites. Unlike a context menu, it needs no right click and holds only the actions on
 * a selection. It closes when the selection is cleared or leaves `root`, on Escape, and on a press outside it.
 *
 * Offsets count the characters of the text of `root`, so `root` must hold the text only, as the tooltips of
 * `TextTip` do, which are rendered elsewhere. Pressing in the menu keeps the selection.
 * @example
 * ```tsx
 * <SelectionMenu root={paragraph()} label="選択範囲の操作">
 *   {(selection, close) => <button onClick={() => { annotate(selection); close(); }}>注釈を付ける</button>}
 * </SelectionMenu>
 * ```
 */
export const SelectionMenu = (p: {
  root: HTMLElement | undefined;
  label: string;
  class?: string;
  children: (selection: TextSelection, close: () => void) => JSX.Element;
}) => {
  const [current, setCurrent] = createSignal<{ anchor: PopoverAnchor; selection: TextSelection }>();

  const update = () => {
    const root = p.root;
    const found = root ? selectionIn(root) : undefined;
    if (!found) return setCurrent(undefined);
    const { range, selection } = found;
    // Kept as it is when unchanged, such as on releasing a button of the menu, so that the button is not rendered anew
    // before its click.
    const shown = current()?.selection;
    if (shown && shown.start === selection.start && shown.end === selection.end) return;
    setCurrent({
      anchor: { getBoundingClientRect: () => range.getBoundingClientRect(), contains: (node) => range.intersectsNode(node) },
      selection,
    });
  };

  /** Closes the menu and clears the selection it acted on. */
  const close = () => {
    setCurrent(undefined);
    document.getSelection()?.removeAllRanges();
  };

  onSettled(() => {
    // Shown only once a selection is made, not while it is dragged; hidden as soon as it is cleared or leaves.
    const onSelectionChange = () => {
      const root = p.root;
      if (current() && (!root || !selectionIn(root))) setCurrent(undefined);
    };
    document.addEventListener("pointerup", update);
    document.addEventListener("keyup", update);
    document.addEventListener("selectionchange", onSelectionChange);
    return () => {
      document.removeEventListener("pointerup", update);
      document.removeEventListener("keyup", update);
      document.removeEventListener("selectionchange", onSelectionChange);
    };
  });

  return (
    <Popover
      open={current() !== undefined}
      onOpenChange={(opened) => {
        if (!opened) setCurrent(undefined);
      }}
    >
      <Popover.Content
        class={cn("flex gap-1 rounded border border-main/30 bg-base p-1 text-sm text-main shadow-xl", p.class)}
        anchor={current()?.anchor}
        gap={6}
        role="toolbar"
        aria-label={p.label}
        // Pressing a button would clear the selection before its click.
        onMouseDown={(event) => event.preventDefault()}
      >
        <Popover.Arrow class={cn(
          "bg-base data-[side=bottom]:border-l data-[side=bottom]:border-t data-[side=top]:border-r",
          "data-[side=top]:border-b border-main/30",
        )} />
        <Show when={current()?.selection}>{(selection) => p.children(selection(), close)}</Show>
      </Popover.Content>
    </Popover>
  );
};
