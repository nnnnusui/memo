import type { Size } from "@/web/type/Size";

/** Viewport coordinates of a box, as `getBoundingClientRect()` gives them. */
export type PlaceRect = { left: number; top: number; right: number; bottom: number };

/**
 * Where a box goes, on which side of the anchor, and where along the box an arrow points at the anchor: across it
 * (`arrowX`) below or above the anchor, down it (`arrowY`) beside it.
 *
 */
export type Placement
  = | { x: number; y: number; side: "top" | "bottom"; arrowX: number }
  | { x: number; y: number; side: "left" | "right"; arrowY: number };

/**
 * Places a box of `size` next to `anchor` like a tooltip: below it, above it when only that fits, otherwise on the
 * roomier side; aligned to its left edge, and clamped into the viewport keeping `margin` where it fits.
 * The arrow points at the middle of the span the box shares with the anchor horizontally, `arrowInset` from its ends.
 *
 */
export const placeNear = (
  anchor: PlaceRect,
  size: Size,
  viewport: Size,
  { gap = 8, margin = 8, arrowInset = 12 }: { gap?: number; margin?: number; arrowInset?: number } = {},
): Placement & { side: "top" | "bottom" } => {
  const clamp = (value: number, length: number, limit: number) =>
    Math.max(margin, Math.min(value, limit - length - margin));
  const below = viewport.height - margin - (anchor.bottom + gap);
  const above = anchor.top - gap - margin;
  const side = size.height <= below || (size.height > above && below >= above) ? "bottom" : "top";
  const y = side === "bottom" ? anchor.bottom + gap : anchor.top - gap - size.height;
  const x = clamp(anchor.left, size.width, viewport.width);
  const shared = (Math.max(anchor.left, x) + Math.min(anchor.right, x + size.width)) / 2 - x;
  const arrowX = Math.max(arrowInset, Math.min(shared, size.width - arrowInset));
  return { x, y: clamp(y, size.height, viewport.height), side, arrowX };
};

/**
 * Places a box of `size` above `anchor`, its right edge at the anchor's, like a toolbar at the end of a selected line:
 * below it when only that fits, otherwise on the roomier side; clamped into the viewport keeping `margin` where it
 * fits. The arrow points at the middle of the span the box shares with the anchor horizontally, `arrowInset` from its
 * ends.
 */
export const placeAboveEnd = (
  anchor: PlaceRect,
  size: Size,
  viewport: Size,
  { gap = 8, margin = 8, arrowInset = 12 }: { gap?: number; margin?: number; arrowInset?: number } = {},
): Placement & { side: "top" | "bottom" } => {
  const clamp = (value: number, length: number, limit: number) =>
    Math.max(margin, Math.min(value, limit - length - margin));
  const above = anchor.top - gap - margin;
  const below = viewport.height - margin - (anchor.bottom + gap);
  const side = size.height <= above || (size.height > below && above >= below) ? "top" : "bottom";
  const y = side === "top" ? anchor.top - gap - size.height : anchor.bottom + gap;
  const x = clamp(anchor.right - size.width, size.width, viewport.width);
  const shared = (Math.max(anchor.left, x) + Math.min(anchor.right, x + size.width)) / 2 - x;
  const arrowX = Math.max(arrowInset, Math.min(shared, size.width - arrowInset));
  return { x, y: clamp(y, size.height, viewport.height), side, arrowX };
};

/**
 * Places a box of `size` beside `anchor` like a tooltip: to its right, to its left when only that fits, otherwise on
 * the roomier side; centered on it vertically, and clamped into the viewport keeping `margin` where it fits. The arrow
 * points at the middle of the span the box shares with the anchor vertically, `arrowInset` from its ends.
 *
 */
export const placeBeside = (
  anchor: PlaceRect,
  size: Size,
  viewport: Size,
  { gap = 8, margin = 8, arrowInset = 12 }: { gap?: number; margin?: number; arrowInset?: number } = {},
): Placement & { side: "left" | "right" } => {
  const clamp = (value: number, length: number, limit: number) =>
    Math.max(margin, Math.min(value, limit - length - margin));
  const right = viewport.width - margin - (anchor.right + gap);
  const left = anchor.left - gap - margin;
  const side = size.width <= right || (size.width > left && right >= left) ? "right" : "left";
  const x = side === "right" ? anchor.right + gap : anchor.left - gap - size.width;
  const y = clamp((anchor.top + anchor.bottom) / 2 - size.height / 2, size.height, viewport.height);
  const shared = (Math.max(anchor.top, y) + Math.min(anchor.bottom, y + size.height)) / 2 - y;
  const arrowY = Math.max(arrowInset, Math.min(shared, size.height - arrowInset));
  return { x: clamp(x, size.width, viewport.width), y, side, arrowY };
};

/**
 * A `clip-path` covering the viewport except `rect` grown by `padding`, for a backdrop leaving the anchor uncovered
 * (and reachable by the pointer): the viewport, then the hole traced the other way round.
 *
 */
export const spotlightClipPath = (rect: PlaceRect, padding = 4) => {
  const [left, top, right, bottom] = [rect.left - padding, rect.top - padding, rect.right + padding, rect.bottom + padding];
  return `polygon(0 0, 0 100%, 100% 100%, 100% 0, 0 0, ${left}px ${top}px, ${right}px ${top}px, ${right}px ${bottom}px, ${left}px ${bottom}px, ${left}px ${top}px, 0 0)`;
};
