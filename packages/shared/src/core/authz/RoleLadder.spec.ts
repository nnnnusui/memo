import { describe, expect, it } from "vitest";

import { RoleLadder } from "./RoleLadder";

describe("RoleLadder", () => {
  const roles = RoleLadder.of(["viewer", "editor", "owner"] as const);

  it("lets each role include the ones before it, and no role include anything", () => {
    expect(roles.includes("owner", "viewer")).toBe(true);
    expect(roles.includes("viewer", "editor")).toBe(false);
    expect(roles.includes(undefined, "viewer")).toBe(false);
  });

  it("picks the stronger of two roles, and tells roles from other values", () => {
    expect(roles.stronger("editor", "viewer")).toBe("editor");
    expect(roles.stronger(undefined, "viewer")).toBe("viewer");
    expect(roles.is("editor")).toBe(true);
    expect(roles.is("admin")).toBe(false);
  });
});
