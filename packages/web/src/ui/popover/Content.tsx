import { Portal, type JSX } from "@solidjs/web";
import { createContext, createEffect, createSignal, omit, Show, useContext, type Accessor, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { placeBeside, placeNear, type PlaceRect, type Placement } from "@/web/fn/place";
import type { Size } from "@/web/type/Size";
import { createFocusScope, FocusScopeProvider } from "@/web/ui/focus";

import { usePopoverContext } from "./Root";

/**
 * An element, or anything with a box, such as the range of a text selection. A press inside it does not close the
 * popover.
 * @example
 *   const anchor: PopoverAnchor = { getBoundingClientRect: () => range.getBoundingClientRect(), contains: () => false };
 */
export type PopoverAnchor = Pick<Element, "getBoundingClientRect"> & { contains: (node: Node) => boolean };

type ContentProps = Omit<JSX.IntrinsicElements["dialog"], "children" | "class"> & ParentProps<{
  class?: string;
  anchor?: PopoverAnchor | undefined;
  /** In pixels. */
  gap?: number;
  /** `vertical`, below or above the anchor, by default. */
  axis?: "vertical" | "horizontal";
  /** In place of the placement that `axis` chooses. */
  place?: Placer | undefined;
  /**
   * Whether opening moves the focus into the content, as `<dialog>`'s `show()` does; `true` by default. `false` is for
   * content shown beside where the user is typing or selecting, so that keys keep reaching the element that has the
   * focus.
   */
  takeFocus?: boolean | undefined;
  /** `false` for what is open by the focus alone, which a press elsewhere moves by itself. */
  closeOnPress?: boolean;
  /** Called with the element of the content each time it opens. */
  onElement?: (element: HTMLElement) => void;
}>;

export type Placer = (anchor: PlaceRect, size: Size, viewport: Size, options: { gap?: number }) => Placement;

const PlacementContext = createContext<Accessor<Placement | undefined>>();

/** Throws outside a Popover.Content. */
export const usePlacement = () => {
  const context = useContext(PlacementContext);
  if (!context) throw new Error("<Popover.Content /> is not available");
  return context;
};

/** Hidden until placed, as the placement needs its size. */
const Dialog = (p: ContentProps & { anchor: PopoverAnchor }) => {
  const wrappedProps = omit(p, "class", "anchor", "children", "gap", "axis", "place", "takeFocus", "closeOnPress", "onElement");
  const popover = usePopoverContext();
  const [placement, setPlacement] = createSignal<Placement>();
  const [dialog, setDialog] = createSignal<HTMLDialogElement | undefined>(undefined, { ownedWrite: true });
  const scope = createFocusScope("popover", dialog);

  createEffect(() => ({
    anchor: p.anchor,
    element: dialog(),
    placer: p.place ?? (p.axis === "horizontal" ? placeBeside : placeNear),
    gap: p.gap,
    takeFocus: p.takeFocus ?? true,
  }), ({ anchor, element, placer, gap, takeFocus }) => {
    if (!element) return;
    const place = () => setPlacement(placer(
      anchor.getBoundingClientRect(),
      { width: element.offsetWidth, height: element.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
      gap === undefined ? {} : { gap },
    ));
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    const observer = new ResizeObserver(schedule);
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
    place();
    observer.observe(element);
    // Anything else than an element, such as a selected range, cannot be observed; scrolls and resizes still move it.
    if (anchor instanceof Element) observer.observe(anchor);
    window.addEventListener("resize", schedule);
    document.addEventListener("scroll", schedule, true);
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", schedule);
      document.removeEventListener("scroll", schedule, true);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  });

  return (
    // Not scrolled itself, so that Popover.Arrow can stick out of it.
    <dialog {...wrappedProps}
      ref={(element) => {
        setDialog(() => element);
        p.onElement?.(element);
      }}
      id={popover.contentId}
      class={cn("fixed inset-auto z-[1000] m-0 p-0 overflow-visible", p.class)}
      style={{
        left: `${placement()?.x ?? 0}px`,
        top: `${placement()?.y ?? 0}px`,
        visibility: placement() ? "visible" : "hidden",
      }}
      data-popover=""
      data-take-focus={p.takeFocus ?? true ? "" : undefined}
      data-side={placement()?.side}
    >
      <FocusScopeProvider scope={scope}>
        <PlacementContext value={placement}>{p.children}</PlacementContext>
      </FocusScopeProvider>
    </dialog>
  );
};

/**
 * Rendered in a Portal, but stays in the Popover's owner, so that contexts reach it. `data-side` is its side of the
 * anchor. Long content has to scroll in an element of the children.
 */
export const Content = (p: ContentProps) => {
  const popover = usePopoverContext();
  const anchor = () => (popover.opened ? p.anchor ?? popover.anchor : undefined);

  return (
    <Show when={anchor()}>
      {(anchor) => (
        <Portal>
          <Dialog {...p} anchor={anchor()} />
        </Portal>
      )}
    </Show>
  );
};
