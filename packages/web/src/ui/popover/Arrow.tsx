import { cn } from "@/web/fn/cn";
import type { Placement } from "@/web/fn/place";

import { usePlacement } from "./Content";

/** Where along the content's edge the arrow goes: across it below or above the anchor, down it beside it. */
const arrowStyleOf = (placement: Placement | undefined): Record<string, string> => {
  if (!placement) return { left: "0px" };
  return "arrowX" in placement ? { left: `${placement.arrowX}px` } : { top: `${placement.arrowY}px` };
};

/**
 * An arrow on the edge of the Popover.Content facing the anchor, pointing at it; in Popover.Content.
 * `data-side` is the content's side of the anchor: `bottom` when it is below, `right` when it is to its right. Colored by
 * `class`.
 */
export const Arrow = (p: { class?: string }) => {
  const placement = usePlacement();

  return (
    <div
      class={cn(
        "pointer-events-none",
        "absolute data-[side=bottom]:-top-1.5 data-[side=right]:-left-1.5 data-[side=left]:-right-1.5",
        "data-[side=top]:-bottom-1.5 size-3 data-[side=bottom]:-translate-x-1/2",
        "data-[side=left]:-translate-y-1/2 data-[side=right]:-translate-y-1/2",
        "data-[side=top]:-translate-x-1/2 rotate-45",
        p.class,
      )}
      style={arrowStyleOf(placement())}
      aria-hidden="true"
      data-side={placement()?.side}
    />
  );
};
