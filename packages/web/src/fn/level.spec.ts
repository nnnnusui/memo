import { describe, expect, it } from "vitest";

import { longestRise, spacesFor } from "./level";

describe("longestRise", () => {
  it("leaves out the fewest that are out of order", () => {
    expect(longestRise([])).toEqual([]);
    expect(longestRise([0, 1, 2])).toEqual([0, 1, 2]);
    expect(longestRise([0, 3, 1, 2])).toEqual([0, 2, 3]);
    expect(longestRise([4, 0, 1, 5, 2])).toHaveLength(3);
  });

  it("takes only one of those that are equal", () => {
    expect(longestRise([0, 1, 1, 2])).toHaveLength(3);
  });
});

describe("spacesFor", () => {
  it("adds space above the higher of each pair, which moves what is below it", () => {
    const tops = [{ left: 0, right: 0 }, { left: 50, right: 20 }, { left: 70, right: 90 }];
    expect(spacesFor(tops)).toEqual([{ left: 0, right: 0 }, { left: 0, right: 30 }, { left: 50, right: 0 }]);
  });

  it("adds none while everything is level", () => {
    expect(spacesFor([{ left: 10, right: 10 }, { left: 40, right: 40 }])).toEqual([{ left: 0, right: 0 }, { left: 0, right: 0 }]);
  });
});
