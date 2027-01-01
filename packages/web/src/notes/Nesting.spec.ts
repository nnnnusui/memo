import { describe, expect, it } from "vitest";

import { Annotate, type Step } from "./Annotate";
import { bodyOf, type Tree } from "./bodyFixture";
import { Nesting } from "./Nesting";
import { Prediction } from "./Prediction";
import type { Views } from "./Referents";

type Move = "deeper" | "shallower";

/** Of moving `_`. */
const moved = (move: Move, tree: Tree) => {
  const { views, at, read } = bodyOf(tree);
  const from = Nesting.placeOf(views, at("_"));
  const found = Nesting[move](views, from);
  if (!found) return undefined;
  const { steps } = Nesting.place(found.to, found.to.after, found.alone);
  return read(Prediction.of(views, [...steps, Annotate.removeBlock(from.at.document, from.at.block)]).views);
};

describe("Nesting", () => {
  it("goes out by way of a new section beside each section, and the same way back", () => {
    const places: Tree[] = [
      ["a", ["b", ["c", "_"]], "z"],
      ["a", ["b", ["c"], ["_"]], "z"],
      ["a", ["b", ["c"], "_"], "z"],
      ["a", ["b", ["c"]], ["_"], "z"],
      ["a", ["b", ["c"]], "_", "z"],
    ];
    for (const [index, place] of places.entries()) {
      expect(moved("shallower", place)).toEqual(places[index + 1]);
      if (index > 0) expect(moved("deeper", place)).toEqual(places[index - 1]);
    }
  });

  it("moves a text that only the client has, each time from the body without it", () => {
    const tree: Tree = ["a", ["b"], "z"];
    const walked = (moves: readonly Move[]) => {
      const { views: before, at, read: readFrom } = bodyOf(tree);
      let views: Views = before;
      const apply = (steps: readonly Step[]) => {
        ({ views } = Prediction.of(views, steps));
        return readFrom(views);
      };
      let text = Nesting.place(at("b"), at("b").block, false);
      let read = apply(text.steps);
      for (const move of moves) {
        const next = Nesting[move](views, text);
        if (!next) return undefined;
        // Nothing was sent, so the old place goes as if it had never been.
        apply([Annotate.removeBlock(text.at.document, text.at.block)]);
        text = Nesting.place(next.to, next.to.after, next.alone);
        read = apply(text.steps);
      }
      return { read, in: text.at.document === at("a").document ? "outermost" : "section", alone: text.alone };
    };
    expect(walked([])).toEqual({ read: ["a", ["b", "_"], "z"], in: "section", alone: false });
    expect(walked(["shallower"])).toEqual({ read: ["a", ["b"], ["_"], "z"], in: "outermost", alone: true });
    expect(walked(["shallower", "shallower"])).toEqual({ read: ["a", ["b"], "_", "z"], in: "outermost", alone: false });
    expect(walked(["shallower", "shallower", "deeper", "deeper"])).toEqual({ read: ["a", ["b", "_"], "z"], in: "section", alone: false });
    expect(walked(["deeper", "shallower", "shallower", "shallower"])).toEqual({ read: ["a", ["b"], "_", "z"], in: "outermost", alone: false });
    expect(walked(["deeper", "deeper"])).toBeUndefined();
  });

  it("goes in no further than one level below what comes before it", () => {
    expect(moved("deeper", ["a", "_"])).toEqual(["a", ["_"]]);
    expect(moved("deeper", ["a", ["_"]])).toBeUndefined();
    expect(moved("deeper", [["_", "b"]])).toBeUndefined();
  });

  it("does not go out from before other blocks of its section, whose order it would change", () => {
    expect(moved("shallower", [["a", "_", "b"]])).toBeUndefined();
    expect(moved("shallower", [["_", "b"]])).toBeUndefined();
  });

  it("removes the sections that are left without a block, but not the last block's outermost body", () => {
    const removed = (tree: Tree) => {
      const { views, at, read } = bodyOf(tree);
      return read(Prediction.of(views, Nesting.remove(views, at("_"))).views);
    };
    expect(removed(["a", ["b", "_"]])).toEqual(["a", ["b"]]);
    expect(removed(["a", [["_"]]])).toEqual(["a"]);
    expect(removed(["_"])).toEqual([]);
  });
});
