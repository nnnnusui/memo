import { describe, expect, it } from "vitest";

import { Actor } from "../es/Actor";
import { sample, scopes } from "./sample";

describe("createScopes", () => {
  it("gives the strongest role granted on an ID or above it", async () => {
    const { load } = sample();
    expect(await scopes.standing(load, Actor.user("alice"), "p")).toEqual({ role: "owner" });
    expect(await scopes.standing(load, Actor.user("bob"), "p")).toEqual({ role: "reader" });
    expect(await scopes.standing(load, Actor.user("carol"), "p")).toEqual({});
  });

  it("delegates a role where a node says, for as long as the role it builds on holds", async () => {
    const { load, send } = sample();
    expect(await scopes.standing(load, Actor.user("bob"), "d")).toEqual({ role: "reader", delegated: "writer" });
    send("b", "revoke", { user: "bob" });
    expect(await scopes.standing(load, Actor.user("bob"), "d")).toEqual({});
  });

  it("follows the latest parent of an ID, and gives nothing for an ID with no access", async () => {
    const { load, send } = sample();
    send("c", "attach", { scope: "c", kind: "book" });
    send("c", "open", { scope: "c", owner: "carol" });
    send("p", "reparent", { parent: "c" });
    expect(await scopes.standing(load, Actor.user("carol"), "p")).toEqual({ role: "owner" });
    expect(await scopes.standing(load, Actor.user("alice"), "p")).toEqual({});
    expect(await scopes.standing(load, Actor.user("alice"), "unknown")).toEqual({});
  });

  it("gives a user the strongest of their own grant, the signed-in users' and everyone's", async () => {
    const { load, send } = sample();
    send("b", "grantGroup", { group: "everyone", role: "reader" });
    send("p", "open", { scope: "p", owner: "alice" });
    send("p", "grantGroup", { group: "signedIn", role: "writer" });
    expect((await scopes.standing(load, Actor.user("carol"), "p")).role).toBe("writer");
    expect((await scopes.standing(load, Actor.user("carol"), "b")).role).toBe("reader");
    expect((await scopes.standing(load, Actor.anonymous("guest-1"), "p")).role).toBe("reader");
    expect(await scopes.canRead(load, Actor.anonymous("guest-1"), "d")).toBe(true);
    send("b", "revokeGroup", { group: "everyone" });
    expect((await scopes.standing(load, Actor.anonymous("guest-1"), "p")).role).toBeUndefined();
  });

  it("ignores a grant of a role outside the ladder", async () => {
    const { load, send } = sample();
    send("b", "grant", { user: "carol", role: "admin" });
    expect(await scopes.standing(load, Actor.user("carol"), "p")).toEqual({});
  });

  it("lets the system read everything, and a user what they hold the read role on", async () => {
    const { load } = sample();
    expect(await scopes.canRead(load, Actor.system, "p")).toBe(true);
    expect(await scopes.canRead(load, Actor.user("bob"), "p")).toBe(true);
    expect(await scopes.canRead(load, Actor.user("carol"), "p")).toBe(false);
  });
});
