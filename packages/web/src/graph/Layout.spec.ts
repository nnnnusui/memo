import { describe, expect, it } from "vitest";

import { Layout, type LayerEdge } from "./Layout";

const above = (upper: string, lower: string): LayerEdge => ({ kind: "above", upper, lower });
const same = (from: string, to: string): LayerEdge => ({ kind: "same", from, to });

describe("Layout.ranks", () => {
  it("puts a lower end below its upper end along the longest path", () => {
    const rank = Layout.ranks(["child", "father", "grandfather", "mother"], [
      above("grandfather", "father"), above("father", "child"), above("mother", "child"),
    ]);
    expect(Object.fromEntries(rank)).toEqual({ grandfather: 0, father: 1, mother: 0, child: 2 });
  });

  it("puts the ends of a same edge on the lower of their layers, and a node with no edges on the top one", () => {
    const rank = Layout.ranks(["a", "b", "sibling", "alone"], [above("a", "b"), same("b", "sibling")]);
    expect(Object.fromEntries(rank)).toEqual({ a: 0, b: 1, sibling: 1, alone: 0 });
    const family = Layout.ranks(["grandfather", "father", "mother", "child"], [
      above("grandfather", "father"), above("mother", "child"), above("father", "child"), same("father", "mother"),
    ]);
    expect(Object.fromEntries(family)).toEqual({ grandfather: 0, father: 1, mother: 1, child: 2 });
  });

  it("ends on a cycle", () => {
    const rank = Layout.ranks(["a", "b"], [above("a", "b"), above("b", "a")]);
    expect([...rank.keys()].sort()).toEqual(["a", "b"]);
  });
});

describe("Layout.layered", () => {
  it("draws upper layers above lower ones, and the same layout for the same input", () => {
    const edges = [above("father", "child"), above("mother", "child")];
    const layout = Layout.layered(["child", "father", "mother"], edges);
    const y = (key: string) => layout.positions.get(key)!.y;
    expect(y("father")).toBe(y("mother"));
    expect(y("child")).toBeGreaterThan(y("father"));
    expect(Layout.layered(["child", "father", "mother"], edges)).toEqual(layout);
  });

  it("orders a layer by the positions of the neighbors above it, so the edges do not cross", () => {
    const layout = Layout.layered(["a", "b", "ofB", "ofA"], [above("a", "ofA"), above("b", "ofB")]);
    const x = (key: string) => layout.positions.get(key)!.x;
    expect(x("ofA")).toBeLessThan(x("ofB"));
  });
});

describe("Layout.force", () => {
  it("keeps every node inside the canvas, apart from the others, and the same for the same input", () => {
    const nodes = ["a", "b", "c", "d"];
    const edges = [{ from: "a", to: "b" }, { from: "b", to: "c" }, { from: "c", to: "a" }];
    const layout = Layout.force(nodes, edges);
    const points = nodes.map((key) => layout.positions.get(key)!);
    for (const point of points) {
      expect(point.x).toBeGreaterThan(0);
      expect(point.y).toBeGreaterThan(0);
      expect(point.x).toBeLessThan(layout.width);
      expect(point.y).toBeLessThan(layout.height);
    }
    for (const [i, a] of points.entries()) {
      for (const b of points.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(40);
    }
    expect(Layout.force(nodes, edges)).toEqual(layout);
  });

  it("keeps groups that share no edge near each other", () => {
    const layout = Layout.force(["a", "b", "c", "d"], [{ from: "a", to: "b" }, { from: "c", to: "d" }]);
    expect(Math.max(layout.width, layout.height)).toBeLessThan(600);
  });

  it("lays out nothing as an empty canvas", () => {
    expect(Layout.force([], [])).toEqual({ positions: new Map(), width: 0, height: 0 });
  });
});
