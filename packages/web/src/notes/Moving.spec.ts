import { describe, expect, it } from "vitest";

import { bodyOf, type Tree } from "./bodyFixture";
import { Moving } from "./Moving";
import { Nesting, type BlockAt, type Place } from "./Nesting";
import { Prediction } from "./Prediction";

type Body = ReturnType<typeof bodyOf>;

/** Of moving `x`, or the section that `x` starts with `section`, and of what takes that back, and that back again. */
const moved = (tree: Tree, to: (body: Body, at: BlockAt) => { to: Place; alone?: boolean } | undefined, section = false) => {
  const body = bodyOf(tree);
  const at = section ? body.sectionOf("x") : body.at("x");
  const found = to(body, at);
  if (!found) return undefined;
  const done = Prediction.of(body.views, Moving.steps(body.views, at, found.to, found.alone));
  const undone = Prediction.of(done.views, done.reverting!);
  expect(body.read(undone.views)).toEqual(tree);
  expect(body.read(Prediction.of(undone.views, undone.reverting!).views)).toEqual(body.read(done.views));
  return body.read(done.views);
};

const after = (name: string) => ({ at }: Body) => ({ to: { ...at(name), after: at(name).block } });

const through = (tree: Tree, by: "up" | "down", section = false) => {
  const seen: Tree[] = [tree];
  for (let now = tree; seen.length < 20;) {
    const then = moved(now, ({ views }, at) => {
      const to = Moving.next(views, at, by);
      return to && { to };
    }, section);
    if (!then) break;
    seen.push(then);
    now = then;
  }
  return seen;
};

describe("moving a block", () => {
  it("goes up and down through every place, in and out of sections", () => {
    const places: Tree[] = [
      ["x", "a", ["b", ["c"]], "z"],
      ["a", "x", ["b", ["c"]], "z"],
      ["a", ["x", "b", ["c"]], "z"],
      ["a", ["b", "x", ["c"]], "z"],
      ["a", ["b", ["x", "c"]], "z"],
      ["a", ["b", ["c", "x"]], "z"],
      ["a", ["b", ["c"], "x"], "z"],
      ["a", ["b", ["c"]], "x", "z"],
      ["a", ["b", ["c"]], "z", "x"],
    ];
    expect(through(places[0]!, "down")).toEqual(places);
    expect(through(places.at(-1)!, "up")).toEqual([...places].reverse());
  });

  it("takes a section with all in it, but not to the start of another", () => {
    expect(through([["x", ["y"]], ["b"], "z"], "down", true)).toEqual([
      [["x", ["y"]], ["b"], "z"],
      [["b", ["x", ["y"]]], "z"],
      [["b"], ["x", ["y"]], "z"],
      [["b"], "z", ["x", ["y"]]],
    ]);
  });

  it("leaves a heading at the start of its body", () => {
    expect(through(["#a", ["#b", "c"], "x"], "up")).toEqual([
      ["#a", ["#b", "c"], "x"],
      ["#a", ["#b", "c", "x"]],
      ["#a", ["#b", "x", "c"]],
      ["#a", "x", ["#b", "c"]],
    ]);
    const { views, at } = bodyOf(["#a", "b"]);
    expect([Moving.moves(views, at("#a")), Moving.moves(views, at("b"))]).toEqual([false, true]);
    expect(Moving.next(views, at("#a"), "down")).toBeUndefined();
  });

  it("removes the sections that are left without a block, but not the one that the block goes to", () => {
    expect(moved([[["x"]], "a"], after("a"))).toEqual(["a", "x"]);
    expect(moved([["x"], "a"], after("a"))).toEqual(["a", "x"]);
    expect(moved([["b", ["x"]]], after("b"))).toEqual([["b", "x"]]);
    // Its own section is all that is left around it.
    expect(moved([["x"]], ({ views }, at) => ({ to: Moving.next(views, at, "up")! }))).toEqual(["x"]);
  });

  it("goes nowhere that it is already, nor into itself", () => {
    const { views, at, sectionOf } = bodyOf(["a", "b", ["c", ["d"]]]);
    const to = (name: string, atStart = false) => ({ ...at(name), after: atStart ? null : at(name).block });
    expect(Moving.allows(views, at("b"), to("a"))).toBe(false);
    expect(Moving.allows(views, at("b"), to("b"))).toBe(false);
    expect(Moving.allows(views, at("a"), to("a", true))).toBe(false);
    expect(Moving.allows(views, sectionOf("c"), to("d"))).toBe(false);
    expect(Moving.allows(views, sectionOf("d"), to("d", true))).toBe(false);
    expect(Moving.allows(views, at("b"), to("d"))).toBe(true);
  });

  it("goes in and out at the end of sections as an empty text does", () => {
    const nested = (by: "deeper" | "shallower") => ({ views }: Body, at: BlockAt) => Nesting[by](views, Nesting.placeOf(views, at));
    const places: Tree[] = [["a", ["b", "x"], "z"], ["a", ["b"], ["x"], "z"], ["a", ["b"], "x", "z"]];
    expect(moved(places[0]!, nested("shallower"))).toEqual(places[1]);
    expect(moved(places[1]!, nested("shallower"))).toEqual(places[2]);
    expect(moved(places[2]!, nested("deeper"))).toEqual(places[1]);
    expect(moved(places[1]!, nested("deeper"))).toEqual(places[0]);
  });
});
