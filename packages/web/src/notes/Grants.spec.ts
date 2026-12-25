import { describe, expect, it } from "vitest";

import type { Target } from "@/shared/core/es/runtime/Command";

import { Grants } from "./Grants";

const views = (grants: Record<string, Record<string, string>>) => ({
  view: (target: Target) => {
    if (target.kind !== "access" || !grants[target.id]) return undefined;
    const { everyone, signedIn, ...users } = grants[target.id]!;
    const groups = { ...(everyone ? { everyone } : {}), ...(signedIn ? { signedIn } : {}) };
    return { scope: target.id, opened: true, grants: users, groups };
  },
  pieceText: () => undefined,
});

describe("Grants", () => {
  const sample = views({ w: { A: "owner", B: "viewer" }, d: { B: "editor", C: "commenter" } });

  it("gives the strongest role granted on any of the scopes", () => {
    expect(Grants.roleOf(sample, ["w", "d"], "B")).toBe("editor");
    expect(Grants.roleOf(sample, ["w"], "B")).toBe("viewer");
    expect(Grants.roleOf(sample, ["w", "d"], "E")).toBeUndefined();
  });

  it("adds what signed-in users and everyone are granted, and gives a reader who is not signed in only everyone's", () => {
    const open = views({ w: { A: "owner", everyone: "viewer" }, d: { signedIn: "commenter" } });
    expect(Grants.roleOf(open, ["w", "d"], "E")).toBe("commenter");
    expect(Grants.roleOf(open, ["w", "d"], undefined)).toBe("viewer");
    expect(Grants.groupRoleOf(open, ["w", "d"], "signedIn")).toBe("commenter");
  });

  it("lists the users of the scopes once each, and knows a scope without access as undefined", () => {
    expect(Grants.users(sample, ["w", "d"])).toEqual(["A", "B", "C"]);
    expect(Grants.on(sample, "x")).toBeUndefined();
  });
});
