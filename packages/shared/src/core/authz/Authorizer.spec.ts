import { describe, expect, it } from "vitest";

import { Actor } from "../es/Actor";
import { Command } from "../es/runtime/Command";
import { allowed, createAuthorizer, forbidden, Rule, type EngineReason, type Rules } from "./Authorizer";
import { event, sampleIndex, scopes, type SampleAttributes, type SampleRole } from "./sample";

type Reason = { kind: "locked"; page: string };

const index = sampleIndex();
const locked = new Set(["p"]);

const rules: Rules<SampleRole, SampleAttributes, EngineReason<SampleRole> | Reason> = {
  page: {
    read: ({ target, needs }) => needs("reader", target.id),
    "*": Rule.all(
      ({ target, needs }) => needs("writer", target.id),
      async ({ target, load }) => ((await load(target)) === "locked" ? forbidden({ kind: "locked", page: target.id }) : allowed),
    ),
  },
  book: { rename: ({ target, needs }) => needs("owner", target.id) },
};

const authorize = createAuthorizer<SampleRole, SampleAttributes, Reason>({
  scopes,
  index: () => index,
  load: async (target) => (locked.has(target.id) ? "locked" : "open"),
  rules,
});

const ask = (user: string, target: string, kind: string) => {
  const [targetKind, id] = target.split(":") as [string, string];
  return authorize({ actor: Actor.user(user), target: { kind: targetKind, id }, command: Command.create(kind, {}) });
};

describe("createAuthorizer", () => {
  it("decides by the rule of the command, or the kind's fallback", async () => {
    expect(await ask("bob", "page:p", "read")).toEqual({ ok: true });
    expect(await ask("bob", "page:d", "write")).toEqual({ ok: true });
    expect(await ask("carol", "page:p", "read")).toEqual({ ok: false, reason: { kind: "needsRole", role: "reader", scope: "p" } });
  });

  it("stops at the first rule of `Rule.all` that forbids", async () => {
    expect(await ask("bob", "page:p", "write")).toMatchObject({ reason: { kind: "needsRole", role: "writer" } });
    expect(await ask("alice", "page:p", "write")).toEqual({ ok: false, reason: { kind: "locked", page: "p" } });
  });

  it("is fail-closed: a kind without rules is an unknown scope, and a command without a rule is forbidden", async () => {
    expect(await ask("alice", "shelf:s", "rename")).toEqual({ ok: false, reason: { kind: "unknownScope", id: "s" } });
    expect(await ask("alice", "book:b", "delete")).toEqual({
      ok: false, reason: { kind: "noRule", target: "book", command: "delete" },
    });
  });

  it("decides an anonymous actor by what everyone is granted, and gives the rule no user", async () => {
    const open = scopes.apply(index, event("access:b", "groupGranted", { group: "everyone", role: "reader" }));
    const byEveryone = createAuthorizer<SampleRole, SampleAttributes, Reason>({
      scopes,
      index: () => open,
      load: async () => "open",
      rules: { page: { "*": ({ user, target, needs }) => (user === undefined ? needs("reader", target.id) : forbidden({ kind: "malformed" })) } },
    });
    const read = { actor: Actor.anonymous("guest-1"), target: { kind: "page", id: "p" }, command: Command.create("read", {}) };
    expect(await byEveryone(read)).toEqual({ ok: true });
    expect(await authorize(read)).toMatchObject({ reason: { kind: "needsRole" } });
  });

  it("allows any command of the system actor", async () => {
    const decision = await authorize({ actor: Actor.system, target: { kind: "shelf", id: "s" }, command: Command.create("x", {}) });
    expect(decision).toEqual({ ok: true });
  });
});
