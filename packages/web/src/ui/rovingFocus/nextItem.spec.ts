import { describe, expect, it } from "vitest";

import { nextItem } from "./nextItem";

describe("nextItem", () => {
  const items = ["a", "b", "c"];

  it("moves along the orientation, around the ends", () => {
    expect(nextItem(items, "a", "ArrowRight", "horizontal")).toBe("b");
    expect(nextItem(items, "c", "ArrowRight", "horizontal")).toBe("a");
    expect(nextItem(items, "a", "ArrowUp", "vertical")).toBe("c");
  });

  it("leaves the keys of the other orientation alone", () => {
    expect(nextItem(items, "a", "ArrowDown", "horizontal")).toBeUndefined();
    expect(nextItem(items, "a", "ArrowRight", "vertical")).toBeUndefined();
  });

  it("goes to the ends by Home and End", () => {
    expect(nextItem(items, "b", "Home", "horizontal")).toBe("a");
    expect(nextItem(items, "b", "End", "vertical")).toBe("c");
  });

  it("begins at an end when the current item is gone", () => {
    expect(nextItem(items, "gone", "ArrowRight", "horizontal")).toBe("a");
    expect(nextItem(items, undefined, "ArrowLeft", "horizontal")).toBe("c");
    expect(nextItem([], undefined, "ArrowLeft", "horizontal")).toBeUndefined();
  });
});
