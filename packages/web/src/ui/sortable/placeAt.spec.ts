import { describe, expect, it } from "vitest";

import { isOwnPlace, placeAt, type SortableItem, type SortableList } from "./placeAt";

/**
 * Each leaf is 10 high, with 10 after it:
 *   a    0-10
 *   s: b 20-30, c 40-50
 *   t: d 60-70, u: e 80-90
 *   f    100-110
 */
const fixture = () => {
  const list = (of: string, within?: SortableItem<string>): SortableList<string> =>
    ({ of, level: within ? within.list.level + 1 : 0, within });
  const root = list("root");
  const item = (id: string, its: SortableList<string>): SortableItem<string> => ({ id, list: its });
  const [a, s, t, f] = [item("a", root), item("s", root), item("t", root), item("f", root)];
  const [inS, inT] = [list("s", s), list("t", t)];
  const [b, c, d, u] = [item("b", inS), item("c", inS), item("d", inT), item("u", inT)];
  const e = item("e", list("u", u));
  const all = { a, s, b, c, t, d, u, e, f };
  const leaves = [a, b, c, d, e, f];
  const boxOf = (of: SortableItem<string>) => {
    if (of === s) return { top: 20, bottom: 50 };
    const top = leaves.indexOf(of) * 20;
    return { top, bottom: top + 10 };
  };
  return { all, items: Object.values(all), boxOf };
};

type Options = { level?: number; current?: [of: string, after: string | null]; refused?: readonly string[] };

const at = (id: keyof ReturnType<typeof fixture>["all"], y: number, { level, current, refused = [] }: Options = {}) => {
  const { all, items, boxOf } = fixture();
  const currentList = items.find(({ list }) => list.of === current?.[0])?.list;
  const place = placeAt({
    items, boxOf,
    dragged: all[id], y, level,
    current: currentList && current ? { list: currentList, after: current[1] } : undefined,
    allows: ({ list }) => !refused.includes(list.of),
  });
  return place && [place.list.of, place.after, ...isOwnPlace(items, all[id], place) ? ["own"] : []];
};

describe("placeAt", () => {
  it("goes before or after an item by its nearer edge", () => {
    expect(at("f", 22)).toEqual(["s", null]);
    expect(at("f", 28)).toEqual(["s", "b"]);
    expect(at("f", 42)).toEqual(["s", "b"]);
  });

  it("tells the end of a list from the start of the next, and from between them, by the edge", () => {
    expect(at("a", 48)).toEqual(["s", "c"]);
    expect(at("a", 55)).toEqual(["root", "s"]);
    expect(at("a", 62)).toEqual(["t", null]);
  });

  it("stays between two items where it is", () => {
    expect(at("a", 55, { current: ["s", "c"] })).toEqual(["s", "c"]);
    expect(at("a", 55, { current: ["s", "b"] })).toEqual(["root", "s"]);
  });

  it("goes to the level asked for, or the nearest to it", () => {
    expect(at("a", 88, { level: 1 })).toEqual(["t", "u"]);
    expect(at("a", 88, { level: 0 })).toEqual(["root", "t"]);
    expect(at("a", 88, { level: 5 })).toEqual(["u", "e"]);
    // Both sides have one of level 1.
    expect(at("a", 48, { level: 1 })).toEqual(["s", "c"]);
    expect(at("a", 62, { level: 1 })).toEqual(["t", null]);
  });

  it("gives way to the nearest place that is allowed", () => {
    expect(at("a", 88, { refused: ["u"] })).toEqual(["t", "u"]);
    expect(at("a", 88, { refused: ["u", "t"] })).toEqual(["root", "t"]);
    expect(at("a", 28, { refused: ["s"] })).toBeUndefined();
  });

  it("goes to the start and the end of the outermost list past them", () => {
    expect(at("c", -50)).toEqual(["root", null]);
    expect(at("c", 500)).toEqual(["root", "f"]);
  });

  it("does not go into the dragged item, and tells its own place", () => {
    expect(at("s", 22)).toEqual(["root", "a", "own"]);
    expect(at("s", 42)).toEqual(["root", "s", "own"]);
    expect(at("s", 62)).toEqual(["t", null]);
    expect(at("a", 2)).toEqual(["root", null, "own"]);
    expect(at("c", 48)).toEqual(["s", "c", "own"]);
    // Out of its list at its end.
    expect(at("c", 48, { level: 0 })).toEqual(["root", "s"]);
  });
});
