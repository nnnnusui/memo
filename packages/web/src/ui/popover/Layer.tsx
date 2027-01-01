import { Portal, type JSX } from "@solidjs/web";
import { createEffect, createSignal, omit, Show, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { createFocusScope, FocusScopeProvider } from "@/web/ui/focus";

import type { PopoverAnchor } from "./createPlacement";
import { usePopoverContext } from "./Root";

export type LayerProps = Omit<JSX.IntrinsicElements["dialog"], "children" | "class" | "ref"> & ParentProps<{
  class?: string;
  anchor?: PopoverAnchor | undefined;
  /**
   * Whether opening moves the focus into the content, as `<dialog>`'s `show()` does; `true` by default. `false` is for
   * content shown beside where the user is typing or selecting, so that keys keep reaching the element that has the
   * focus.
   */
  takeFocus?: boolean | undefined;
  /** `false` for what is open by the focus alone, which a press elsewhere moves by itself. */
  closeOnPress?: boolean;
}>;

/** One popover of the focus tree, wherever in the window its parts are. Calls `onShown` once it has a size. */
export const Layer = (p: LayerProps & { anchor: PopoverAnchor; onShown?: (element: HTMLElement) => void }) => {
  const wrappedProps = omit(p, "class", "anchor", "children", "takeFocus", "closeOnPress", "onShown");
  const popover = usePopoverContext();
  const [dialog, setDialog] = createSignal<HTMLDialogElement | undefined>(undefined, { ownedWrite: true });
  const scope = createFocusScope("popover", dialog);

  createEffect(() => ({ anchor: p.anchor, element: dialog(), takeFocus: p.takeFocus ?? true }), ({ anchor, element, takeFocus }) => {
    if (!element) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      popover.close();
    };
    // The anchor is left out, so that a press on it toggles the popover rather than closing and reopening it.
    const onPointerDown = (event: PointerEvent) => {
      if (p.closeOnPress === false) return;
      if (event.target instanceof Node && (element.contains(event.target) || anchor.contains(event.target))) return;
      popover.close();
    };
    // The `open` attribute shows the dialog as `show()` does, without its focusing steps.
    if (!element.open) {
      if (takeFocus) element.show();
      else element.setAttribute("open", "");
    }
    p.onShown?.(element);
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  });

  return (
    <dialog {...wrappedProps}
      ref={(element) => setDialog(() => element)}
      id={popover.contentId}
      class={cn("fixed inset-auto z-[1000] m-0 p-0 overflow-visible", p.class)}
      data-popover=""
      data-take-focus={p.takeFocus ?? true ? "" : undefined}
    >
      <FocusScopeProvider scope={scope}>{p.children}</FocusScopeProvider>
    </dialog>
  );
};

/** While the popover is open. In a Portal, but in the Popover's owner, so that contexts reach it. */
export const WhileOpen = (p: { anchor: PopoverAnchor | undefined; children: (anchor: () => PopoverAnchor) => JSX.Element }) => {
  const popover = usePopoverContext();
  const anchor = () => (popover.opened ? p.anchor ?? popover.anchor : undefined);
  return (
    <Show when={anchor()}>
      {(anchor) => <Portal>{p.children(anchor)}</Portal>}
    </Show>
  );
};
