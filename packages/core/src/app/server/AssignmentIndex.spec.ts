import { describe, expect, it } from "vitest";

import { event } from "@/core/domain/readModel/eventFixture";

import { createAssignmentIndex } from "./AssignmentIndex";

describe("createAssignmentIndex", () => {
  it("tells the access an ID names now, and the followers of an ID that name one", () => {
    const index = createAssignmentIndex();
    const assigned = (id: string, follows?: string) =>
      index.apply(event(`assignment:${id}`, "assigned", { access: "a", ...(follows ? { follows } : {}), workspace: "w", attributes: {} }));
    assigned("w");
    assigned("m", "w");
    assigned("t", "w");
    index.apply(event("assignment:m", "reassigned", { access: "b", from: "a" }));
    expect(index.accessOf("m")).toBe("b");
    expect(index.accessOf("x")).toBeUndefined();
    expect(index.followersOf("w", "a")).toEqual(["t"]);
    expect(index.followersOf("w", "b")).toEqual(["m"]);

    index.apply(event("assignment:t", "followed", { follows: "m" }));
    expect(index.followersOf("w", "a")).toEqual([]);
    expect(index.followersOf("m", "a")).toEqual(["t"]);
  });
});
