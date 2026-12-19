import { describe, expect, it, vi } from "vitest";

import { createIdScope } from "./createIdScope";

describe("createIdScope", () => {
  it("joins the segments to the scope's with -, and keeps them as they are at the root", () => {
    expect(createIdScope("notebook-lists", vi.fn()).resolve("memos")).toBe("notebook-lists-memos");
    expect(createIdScope("parent", vi.fn()).resolve("next_id", "aiueo")).toBe("parent-next_id-aiueo");
    expect(createIdScope(undefined, vi.fn()).resolve("side")).toBe("side");
  });

  it("takes lower snake_case only", () => {
    const scope = createIdScope(undefined, vi.fn());
    for (const id of ["a", "memo_share", "v2_x1"]) expect(() => scope.resolve(id)).not.toThrow();
    for (const id of ["", "Item", "item-list", "itemList", "_a", "a_", "a__b", "2a"]) expect(() => scope.resolve(id)).toThrow();
  });

  it("warns when an id is claimed twice while held, and not once released", () => {
    const warn = vi.fn();
    const scope = createIdScope("notebook", warn);
    const first = scope.claim("side");
    expect(first.id).toBe("notebook-side");
    scope.claim("map");
    scope.claim("next_id", "a");
    scope.claim("next_id", "b");
    expect(warn).not.toHaveBeenCalled();
    const second = scope.claim("side");
    expect(warn).toHaveBeenCalledWith("side", "notebook");
    second.release();
    first.release();
    first.release();
    scope.claim("side");
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
