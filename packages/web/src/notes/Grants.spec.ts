import { describe, expect, it } from "vitest";

import type { Target } from "@/shared/core/es/runtime/Command";

import { Grants } from "./Grants";

/** Views of the accesses `grants`, each named by the IDs `names` gives it. */
const views = (grants: Record<string, Record<string, string>>, names: Record<string, string>) => ({
  view: (target: Target) => {
    if (target.kind === "assignment") return names[target.id] && { access: names[target.id], workspace: "w", attributes: {} };
    if (target.kind !== "access" || !grants[target.id]) return undefined;
    const { everyone, signedIn, ...users } = grants[target.id]!;
    return { workspace: "w", grants: users, groups: { ...(everyone ? { everyone } : {}), ...(signedIn ? { signedIn } : {}) } };
  },
  pieceText: () => undefined,
});

describe("Grants", () => {
  const sample = views({
    a: { B: "viewer", A: "owner", everyone: "viewer", signedIn: "commenter" },
    b: { A: "owner", B: "editor" },
  }, { w: "a", d: "b", e: "unread" });

  it("gives the role by the access an ID names alone", () => {
    expect(Grants.roleOf(sample, "d", "B")).toBe("editor");
    expect(Grants.roleOf(sample, "d", "E")).toBeUndefined();
    expect(Grants.roleOf(sample, "w", "B")).toBe("commenter");
    expect(Grants.roleOf(sample, "w", undefined)).toBe("viewer");
    expect(Grants.users(sample, "w")).toEqual(["A", "B"]);
  });

  it("knows no role while the assignment or the access is not known, and names the streams to read as they are", () => {
    expect(Grants.roleOf(sample, "x", "A")).toBeUndefined();
    expect(Grants.on(sample, "e")).toBeUndefined();
    expect(Grants.targetsOf(sample, "x")).toEqual([{ kind: "assignment", id: "x" }]);
    expect(Grants.targetsOf(sample, "d")).toEqual([{ kind: "assignment", id: "d" }, { kind: "access", id: "b" }]);
  });

  it("separates an ID with the grants of the access it had, assigning the new one last", () => {
    const steps = Grants.separate(sample, "w", "A");
    const access = steps[0]!.target.id;
    expect(steps.map(({ target, kind, payload }) => [target.kind, kind, payload])).toEqual([
      ["access", "create", { workspace: "w", owner: "A" }],
      ["access", "grant", { user: "B", role: "viewer" }],
      ["access", "grantGroup", { group: "everyone", role: "viewer" }],
      ["access", "grantGroup", { group: "signedIn", role: "commenter" }],
      ["assignment", "assign", { access, from: "a" }],
    ]);
    expect(Grants.separate(sample, "x", "A")).toEqual([]);
  });
});
