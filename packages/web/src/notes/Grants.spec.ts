import { describe, expect, it } from "vitest";

import type { Target } from "@/shared/core/es/runtime/Command";

import { Grants } from "./Grants";

const views = (grants: Record<string, Record<string, string>>) => ({
  view: (target: Target) => (target.kind === "access" && grants[target.id] ? { scope: target.id, grants: grants[target.id] } : undefined),
  pieceText: () => undefined,
});

describe("Grants", () => {
  const sample = views({ w: { A: "owner", B: "viewer" }, d: { B: "editor", C: "commenter" } });

  it("gives the strongest role granted on any of the scopes", () => {
    expect(Grants.roleOf(sample, ["w", "d"], "B")).toBe("editor");
    expect(Grants.roleOf(sample, ["w"], "B")).toBe("viewer");
    expect(Grants.roleOf(sample, ["w", "d"], "E")).toBeUndefined();
  });

  it("lists the users of the scopes once each, and knows a scope without access as undefined", () => {
    expect(Grants.users(sample, ["w", "d"])).toEqual(["A", "B", "C"]);
    expect(Grants.on(sample, "x")).toBeUndefined();
  });
});
