import type { Size } from "@/web/type/Size";

/** In the coordinates of the viewport, as `getBoundingClientRect()` gives them. */
export type PlaceRect = { left: number; top: number; right: number; bottom: number };

/** `side` is that of the anchor. `arrowX` and `arrowY` are where along the box an arrow points at the anchor. */
export type Placement
  = | { x: number; y: number; side: "top" | "bottom"; arrowX: number }
  | { x: number; y: number; side: "left" | "right"; arrowY: number };

/**
 * Like a tooltip: below the anchor, above it when only that fits, otherwise on the roomier side; aligned to its left
 * edge, and clamped into the viewport keeping `margin` where it fits. The arrow points at the middle of the span that
 * the box shares with the anchor, `arrowInset` from its ends.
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
 * Like a toolbar over the end of a selection: above the anchor, below it when only that fits, otherwise on the roomier
 * side; centered on its right edge, where the arrow points, and clamped as by `placeNear`.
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
  const x = clamp(anchor.right - size.width / 2, size.width, viewport.width);
  const arrowX = Math.max(arrowInset, Math.min(anchor.right - x, size.width - arrowInset));
  return { x, y: clamp(y, size.height, viewport.height), side, arrowX };
};

/** A `DOMRect` keeps its edges on its prototype, which spreading would leave out. */
export const withEdges = ({ left, top, right, bottom }: PlaceRect, edges: Partial<PlaceRect>): PlaceRect =>
  ({ left, top, right, bottom, ...edges });

/** At a corner of a block: outside the `edge` of the anchor, or inside it when there is no room. */
const placeAtCorner = (
  edge: "top" | "bottom",
  corner: "left" | "right",
  anchor: PlaceRect,
  size: Size,
  viewport: Size,
  { gap = 4, margin = 8, arrowInset = 12 }: { gap?: number; margin?: number; arrowInset?: number },
): Placement & { side: "top" | "bottom" } => {
  const clamp = (value: number, length: number, limit: number) =>
    Math.max(margin, Math.min(value, limit - length - margin));
  const room = edge === "top" ? anchor.top : viewport.height - anchor.bottom;
  const outside = size.height <= room - gap - margin;
  const side = outside === (edge === "top") ? "top" : "bottom";
  const y = side === "top" ? anchor[edge] - gap - size.height : anchor[edge] + gap;
  const x = clamp(corner === "left" ? anchor.left : anchor.right - size.width, size.width, viewport.width);
  const arrowX = Math.max(arrowInset, Math.min(anchor[corner] - x, size.width - arrowInset));
  return { x, y: clamp(y, size.height, viewport.height), side, arrowX };
};

type PlaceAtCorner = (
  anchor: PlaceRect,
  size: Size,
  viewport: Size,
  options?: { gap?: number; margin?: number; arrowInset?: number },
) => Placement & { side: "top" | "bottom" };

/**
 * Like a toolbar over the top left corner of a block: above the anchor, or inside it below its top edge when there is
 * no room; aligned to its left edge, where the arrow points, and clamped as by `placeNear`.
 */
export const placeAboveStart: PlaceAtCorner = (anchor, size, viewport, options = {}) =>
  placeAtCorner("top", "left", anchor, size, viewport, options);

/** As `placeAboveStart`, but below the anchor, or inside it above its bottom edge. */
export const placeBelowStart: PlaceAtCorner = (anchor, size, viewport, options = {}) =>
  placeAtCorner("bottom", "left", anchor, size, viewport, options);

const placeBefore = (edge: "top" | "bottom") => (x: number, ...[anchor, size, viewport, options = {}]: Parameters<PlaceAtCorner>) => {
  const fits = x - size.width >= (options.margin ?? 8);
  return placeAtCorner(edge, "right", fits ? withEdges(anchor, { right: x }) : anchor, size, viewport, options);
};

/**
 * As `placeAboveStart`, but with its right edge at `x`, so that it is beside what starts there; aligned to the right edge
 * of the anchor when there is no room left of `x`.
 */
export const placeAboveBefore = placeBefore("top");

/** As `placeAboveBefore`, but below the anchor, or inside it above its bottom edge. */
export const placeBelowBefore = placeBefore("bottom");

/** As `placeNear`, but to the right of the anchor, or to its left, and centered on it vertically. */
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
 * For a backdrop that leaves the anchor uncovered and reachable by the pointer: the viewport, then the hole, which is
 * `rect` grown by `padding`, traced the other way round.
 */
export const spotlightClipPath = (rect: PlaceRect, padding = 4) => {
  const [left, top, right, bottom] = [rect.left - padding, rect.top - padding, rect.right + padding, rect.bottom + padding];
  return `polygon(0 0, 0 100%, 100% 100%, 100% 0, 0 0, ${left}px ${top}px, ${right}px ${top}px, ${right}px ${bottom}px, ${left}px ${bottom}px, ${left}px ${top}px, 0 0)`;
};
