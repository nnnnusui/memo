import { describe, expect, it } from "vitest";

import { stepFrom } from "./stepFrom";

const view = { top: 0, bottom: 100 };
const at = (...tops: number[]) => tops.map((top) => ({ top, bottom: top + 20 }));

describe("stepFrom", () => {
  it("starts from what is in view, or is nearest to it in the direction", () => {
    const items = at(-50, 10, 60, 150);
    expect(stepFrom(undefined, 1, items, view)).toBe(1);
    expect(stepFrom(undefined, -1, items, view)).toBe(2);
    expect(stepFrom(undefined, 1, at(-50, 150), view)).toBe(1);
    expect(stepFrom(undefined, -1, at(-50, 150), view)).toBe(0);
    expect(stepFrom(undefined, 1, at(-90, -50), view)).toBe(1);
    expect(stepFrom(undefined, -1, at(150, 190), view)).toBe(0);
  });

  it("goes by one, and stays at the ends", () => {
    const items = at(10, 30, 50);
    expect(stepFrom(0, 1, items, view)).toBe(1);
    expect(stepFrom(2, 1, items, view)).toBe(2);
    expect(stepFrom(0, -1, items, view)).toBe(0);
  });

  it("goes nowhere without any", () => {
    expect(stepFrom(undefined, 1, [], view)).toBeUndefined();
  });
});
