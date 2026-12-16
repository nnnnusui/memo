import { describe, expect, it } from "vitest";

import { Actor } from "./Actor";

describe("Actor.same", () => {
  it("matches the same user and the same guest, and nothing else", () => {
    expect(Actor.same(Actor.user("a"), Actor.user("a"))).toBe(true);
    expect(Actor.same(Actor.anonymous("g"), Actor.anonymous("g"))).toBe(true);
    expect(Actor.same(Actor.user("a"), Actor.user("b"))).toBe(false);
    expect(Actor.same(Actor.anonymous("g"), Actor.anonymous("h"))).toBe(false);
    expect(Actor.same(Actor.user("g"), Actor.anonymous("g"))).toBe(false);
    expect(Actor.same(Actor.system, Actor.system)).toBe(false);
    expect(Actor.same(undefined, Actor.user("a"))).toBe(false);
  });
});
