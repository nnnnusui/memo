import { describe, expect, it } from "vitest";

import { placeAboveBefore, placeAboveEnd, placeAboveStart, placeBelowBefore, placeBelowStart, placeBeside, placeNear, spotlightClipPath } from "./place";

const viewport = { width: 800, height: 600 };
const size = { width: 200, height: 100 };
const rect = (left: number, top: number, width = 100, height = 20) =>
  ({ left, top, right: left + width, bottom: top + height });

describe("placeAboveStart", () => {
  it("places above the anchor, aligned to its left edge", () => {
    expect(placeAboveStart(rect(100, 300), size, viewport)).toEqual({ x: 100, y: 196, side: "top", arrowX: 12 });
  });

  it("places inside the anchor's top edge when there is no room above, clamped into the viewport", () => {
    expect(placeAboveStart(rect(700, 50), size, viewport)).toEqual({ x: 592, y: 54, side: "bottom", arrowX: 108 });
  });
});

describe("placeBelowStart", () => {
  it("places below the anchor, aligned to its left edge", () => {
    expect(placeBelowStart(rect(100, 300), size, viewport)).toEqual({ x: 100, y: 324, side: "bottom", arrowX: 12 });
  });

  it("places inside the anchor's bottom edge when there is no room below, and stays in view under a long one", () => {
    expect(placeBelowStart(rect(100, 200, 100, 380), size, viewport)).toMatchObject({ y: 476, side: "top" });
    expect(placeBelowStart(rect(100, 200, 100, 2000), size, viewport)).toMatchObject({ y: 492, side: "top" });
  });
});

describe("placeBelowBefore", () => {
  it("places below the anchor, with its right edge at the given place", () => {
    expect(placeBelowBefore(310, rect(300, 300, 400), size, viewport)).toEqual({ x: 110, y: 324, side: "bottom", arrowX: 188 });
  });
});

describe("placeAboveBefore", () => {
  it("places above the anchor, with its right edge at the given place", () => {
    expect(placeAboveBefore(310, rect(300, 300, 400), size, viewport)).toEqual({ x: 110, y: 196, side: "top", arrowX: 188 });
  });

  it("aligns to the right edge of the anchor when there is no room before the given place", () => {
    expect(placeAboveBefore(110, rect(100, 300, 400), size, viewport)).toEqual({ x: 300, y: 196, side: "top", arrowX: 188 });
  });
});

describe("placeNear", () => {
  it("places below the anchor, aligned to its left edge", () => {
    expect(placeNear(rect(100, 100), size, viewport)).toEqual({ x: 100, y: 128, side: "bottom", arrowX: 50 });
  });

  it("places above the anchor when only that fits", () => {
    expect(placeNear(rect(100, 540), size, viewport)).toEqual({ x: 100, y: 432, side: "top", arrowX: 50 });
  });

  it("takes the roomier side when neither fits, clamped into the viewport", () => {
    expect(placeNear(rect(100, 60, 100, 20), { width: 200, height: 580 }, viewport))
      .toMatchObject({ x: 100, y: 12, side: "bottom" });
    expect(placeNear(rect(100, 500, 100, 20), { width: 200, height: 580 }, viewport))
      .toMatchObject({ x: 100, y: 8, side: "top" });
  });

  it("points the arrow at the span shared with the anchor, kept off the box's ends", () => {
    expect(placeNear(rect(100, 100, 600), size, viewport).arrowX).toBe(100);
    expect(placeNear(rect(750, 100, 40), size, viewport).arrowX).toBe(178);
    expect(placeNear(rect(0, 100, 10), size, viewport).arrowX).toBe(12);
  });

  it("clamps horizontally into the viewport", () => {
    expect(placeNear(rect(750, 100), size, viewport).x).toBe(592);
    expect(placeNear(rect(-50, 100), size, viewport).x).toBe(8);
  });
});

describe("placeBeside", () => {
  it("places to the right of the anchor, centered on it, the arrow at its middle", () => {
    expect(placeBeside(rect(100, 100), size, viewport)).toEqual({ x: 208, y: 60, side: "right", arrowY: 50 });
  });

  it("places to the left when only that fits, else on the roomier side, clamped into the viewport", () => {
    expect(placeBeside(rect(600, 100), size, viewport)).toMatchObject({ x: 392, side: "left" });
    expect(placeBeside(rect(400, 100, 200), { width: 700, height: 100 }, viewport)).toMatchObject({ x: 8, side: "left" });
  });

  it("clamps vertically into the viewport, the arrow kept at the anchor", () => {
    expect(placeBeside(rect(100, 0, 100, 20), size, viewport)).toMatchObject({ y: 8, arrowY: 12 });
    expect(placeBeside(rect(100, 580, 100, 20), size, viewport)).toMatchObject({ y: 492, arrowY: 88 });
  });
});

describe("spotlightClipPath", () => {
  it("cuts the padded rect out of the viewport", () => {
    expect(spotlightClipPath(rect(100, 50), 4)).toBe(
      "polygon(0 0, 0 100%, 100% 100%, 100% 0, 0 0, 96px 46px, 204px 46px, 204px 74px, 96px 74px, 96px 46px, 0 0)",
    );
  });
});

describe("placeAboveEnd", () => {
  it("places above the anchor, centered on its right edge", () => {
    expect(placeAboveEnd(rect(300, 300), size, viewport)).toEqual({ x: 300, y: 192, side: "top", arrowX: 100 });
  });

  it("places below the anchor when only that fits", () => {
    expect(placeAboveEnd(rect(300, 50), size, viewport)).toMatchObject({ x: 300, y: 78, side: "bottom" });
  });

  it("stays in the viewport when the anchor is near its left edge", () => {
    expect(placeAboveEnd(rect(10, 300, 40), size, viewport)).toMatchObject({ x: 8, side: "top", arrowX: 42 });
  });

  it("stays in the viewport when the anchor ends near its right edge", () => {
    expect(placeAboveEnd(rect(700, 300, 90), size, viewport)).toMatchObject({ x: 592, side: "top", arrowX: 188 });
  });
});
