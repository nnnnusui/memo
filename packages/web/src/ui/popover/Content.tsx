import { Portal, type JSX } from "@solidjs/web";
import { createContext, createEffect, createSignal, omit, Show, useContext, type Accessor, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { placeBeside, placeNear, type PlaceRect, type Placement } from "@/web/fn/place";
import type { Size } from "@/web/type/Size";

import { usePopoverContext } from "./Root";

/**
 * What the content is placed next to: an element, or anything with a box, such as the range of a text selection. A
 * press inside it does not close the popover.
 * @example
 *   const anchor: PopoverAnchor = { getBoundingClientRect: () => range.getBoundingClientRect(), contains: () => false };
 */
export type PopoverAnchor = Pick<Element, "getBoundingClientRect"> & { contains: (node: Node) => boolean };

type ContentProps = Omit<JSX.IntrinsicElements["dialog"], "children" | "class"> & ParentProps<{
  class?: string;
  /** What to place the content next to. */
  anchor?: PopoverAnchor | undefined;
  /** The space between the anchor and the content, in pixels. */
  gap?: number;
  /** Whether the content goes below or above the anchor (`vertical`, by default), or to its right or left. */
  axis?: "vertical" | "horizontal";
  /** How the content is placed, in place of the placement `axis` chooses, such as `placeAboveEnd`. */
  place?: Placer | undefined;
  /**
   * Whether opening moves the focus into the content, as `<dialog>`'s `show()` does (`true`, by default). `false` for
   * content shown beside where the user is typing or selecting, such as a tooltip or a toolbar on a selection, so
   * that keys keep reaching the element that has the focus.
   */
  takeFocus?: boolean | undefined;
}>;

/** A placement of a box of `size` next to `anchor` in `viewport`, as the functions of `place` give it. */
export type Placer = (anchor: PlaceRect, size: Size, viewport: Size, options: { gap?: number }) => Placement;

const PlacementContext = createContext<Accessor<Placement | undefined>>();

/** The placement of the nearest Popover.Content, e.g. for Popover.Arrow; throws outside it. */
export const usePlacement = () => {
  const context = useContext(PlacementContext);
  if (!context) throw new Error("<Popover.Content /> is not available");
  return context;
};

/**
 * A non-modal dialog placed next to `anchor`, following resizes and scrolls; Escape and a press outside it and the
 * anchor close the popover. Hidden until placed, as the placement needs its size.
 */
const Dialog = (p: ContentProps & { anchor: PopoverAnchor }) => {
  const wrappedProps = omit(p, "class", "anchor", "children", "gap", "axis", "place", "takeFocus");
  const popover = usePopoverContext();
  const [placement, setPlacement] = createSignal<Placement>();
  let dialog: HTMLDialogElement | undefined;

  createEffect(() => p.anchor, (anchor) => {
    if (!dialog) return;
    const element = dialog;
    const placer = p.place ?? (p.axis === "horizontal" ? placeBeside : placeNear);
    const place = () => setPlacement(placer(
      anchor.getBoundingClientRect(),
      { width: element.offsetWidth, height: element.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
      p.gap === undefined ? {} : { gap: p.gap },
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
      if (event.target instanceof Node && (element.contains(event.target) || anchor.contains(event.target))) return;
      popover.close();
    };
    // The `open` attribute shows the dialog as `show()` does, without its focusing steps.
    if (!element.open) {
      if (p.takeFocus ?? true) element.show();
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
      ref={(element) => (dialog = element)}
      id={popover.contentId}
      class={cn("fixed inset-auto z-[1000] m-0 p-0 overflow-visible", p.class)}
      style={{
        left: `${placement()?.x ?? 0}px`,
        top: `${placement()?.y ?? 0}px`,
        visibility: placement() ? "visible" : "hidden",
      }}
      data-side={placement()?.side}
    >
      <PlacementContext value={placement}>{p.children}</PlacementContext>
    </dialog>
  );
};

/**
 * The popover's content. Renders nothing in place; while the popover is open, renders its children in a non-modal
 * `<dialog>` in a Portal, below the anchor (above when only that fits), or beside it (`axis="horizontal"`: to its
 * right, to its left when only that fits), and kept in the viewport. It stays in the Popover's owner, so that contexts
 * reach it. `data-side` is its side of the anchor. Long content scrolls in an element of the children.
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
