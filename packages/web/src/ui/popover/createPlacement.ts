import { createEffect, createSignal, type Accessor } from "solid-js";

import type { PlaceRect, Placement } from "@/web/fn/place";
import type { Size } from "@/web/type/Size";

/**
 * An element, or anything with a box, such as the range of a text selection. A press inside it does not close the
 * popover.
 * @example
 *   const anchor: PopoverAnchor = { getBoundingClientRect: () => range.getBoundingClientRect(), contains: () => false };
 */
export type PopoverAnchor = Pick<Element, "getBoundingClientRect"> & { contains: (node: Node) => boolean };

export type Placer = (anchor: PlaceRect, size: Size, viewport: Size, options: { gap?: number }) => Placement;

/** Follows the sizes of both, scrolls and resizes. `undefined` until `element`, which has to be shown by then, is placed. */
export const createPlacement = (source: Accessor<{
  element: HTMLElement | undefined;
  anchor: PopoverAnchor | undefined;
  placer: Placer;
  /** In pixels. */
  gap: number | undefined;
}>): Accessor<Placement | undefined> => {
  const [placement, setPlacement] = createSignal<Placement>();
  createEffect(source, ({ element, anchor, placer, gap }) => {
    if (!element || !anchor) return;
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
    place();
    observer.observe(element);
    // Anything else than an element, such as a selected range, cannot be observed; scrolls and resizes still move it.
    if (anchor instanceof Element) observer.observe(anchor);
    window.addEventListener("resize", schedule);
    document.addEventListener("scroll", schedule, true);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", schedule);
      document.removeEventListener("scroll", schedule, true);
    };
  });
  return placement;
};

/** Hidden until placed, as the placement needs the size. */
export const placedStyle = (placement: Placement | undefined) => ({
  left: `${placement?.x ?? 0}px`,
  top: `${placement?.y ?? 0}px`,
  visibility: placement ? "visible" : "hidden",
} as const);
