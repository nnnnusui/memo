import { runInDurableObject } from "cloudflare:test";
import { expect, it } from "vitest";

import { uuidv7 } from "@/shared/fn/uuidv7";

import { createStateTable, partsOf } from "./StateTable";
import { stubOf } from "./testing";

it("cuts a text into parts without cutting a character", () => {
  expect(partsOf("ab😀cd", 3)).toEqual(["ab", "😀c", "d"]);
  expect(partsOf("😀", 1).join("")).toBe("😀");
  expect(partsOf("", 3)).toEqual([]);
});

it("keeps a state larger than a row holds", () => runInDurableObject(stubOf("PROJECTION", uuidv7()), (_, { storage }) => {
  const states = createStateTable(storage, 1);
  const loaded = { state: `x${"😀".repeat(3_000_000)}`, facts: { revision: 1 } };
  states.write("a", loaded);
  const held = states.read("a");
  expect(held.kind === "held" && held.loaded.state === loaded.state).toBe(true);
  states.write("a", { state: "short", facts: { revision: 2 } });
  expect(states.read("a")).toEqual({ kind: "held", loaded: { state: "short", facts: { revision: 2 } } });
}));
