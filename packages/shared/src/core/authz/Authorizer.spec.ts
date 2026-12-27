import { describe, expect, it } from "vitest";

import { Actor } from "../es/Actor";
import { Command } from "../es/runtime/Command";
import { allowed, byDomain, createAuthorizer, forbidden, Rule, type EngineReason, type Rules } from "./Authorizer";
import { roles, sample, type SampleAttributes, type SampleRole } from "./sample";

type Reason = { kind: "locked"; page: string };

const locked = new Set(["p"]);

const rules: Rules<SampleRole, SampleAttributes, EngineReason<SampleRole> | Reason> = {
  page: {
    read: ({ target, needs }) => needs("reader", target.id),
    write: async ({ target, assignment, needs }) => {
      const decision = await needs("writer", target.id);
      if (decision.ok || !(await assignment(target.id))?.attributes.draft) return decision;
      return (await needs("reader", target.id)).ok ? byDomain : decision;
    },
    "*": Rule.all(
      ({ target, needs }) => needs("writer", target.id),
      ({ target }) => (locked.has(target.id) ? forbidden({ kind: "locked", page: target.id }) : allowed),
    ),
  },
  book: { rename: ({ target, needs }) => needs("owner", target.id) },
  access: { "*": ({ target, needsOn }) => needsOn("owner", target.id) },
};

const setup = () => {
  const made = sample();
  const authorize = createAuthorizer<SampleRole, SampleAttributes, Reason>({ roles, load: made.load, rules });
  return { ...made, authorize };
};

const ask = (authorize: ReturnType<typeof setup>["authorize"], actor: Actor, target: string, kind: string) => {
  const [targetKind, id] = target.split(":") as [string, string];
  return authorize({ actor, target: { kind: targetKind, id }, command: Command.create(kind, {}) });
};

describe("createAuthorizer", () => {
  it("decides by the rule of the command, or the kind's fallback", async () => {
    const { authorize } = setup();
    expect(await ask(authorize, Actor.user("bob"), "page:p", "read")).toEqual(allowed);
    expect(await ask(authorize, Actor.user("carol"), "page:p", "read")).toEqual({
      ok: false, reason: { kind: "needsRole", role: "reader", scope: "p" },
    });
  });

  it("passes a command on to the domain's rule where a rule says so", async () => {
    const { authorize } = setup();
    expect(await ask(authorize, Actor.user("bob"), "page:d", "write")).toEqual(byDomain);
    expect(await ask(authorize, Actor.user("alice"), "page:d", "write")).toEqual(allowed);
    expect(await ask(authorize, Actor.user("carol"), "page:d", "write")).toMatchObject({ reason: { kind: "needsRole" } });
  });

  it("stops at the first rule of `Rule.all` that forbids", async () => {
    const { authorize } = setup();
    expect(await ask(authorize, Actor.user("bob"), "page:p", "turn")).toMatchObject({ reason: { kind: "needsRole", role: "writer" } });
    expect(await ask(authorize, Actor.user("alice"), "page:p", "turn")).toEqual({ ok: false, reason: { kind: "locked", page: "p" } });
  });

  it("is fail-closed: a kind without rules is an unknown scope, and a command without a rule is forbidden", async () => {
    const { authorize } = setup();
    expect(await ask(authorize, Actor.user("alice"), "shelf:s", "rename")).toEqual({ ok: false, reason: { kind: "unknownScope", id: "s" } });
    expect(await ask(authorize, Actor.user("alice"), "book:b", "delete")).toEqual({
      ok: false, reason: { kind: "noRule", target: "book", command: "delete" },
    });
  });

  it("decides an anonymous actor by what everyone is granted, and gives the rule no user", async () => {
    const { authorize, access, load } = setup();
    const byEveryone = createAuthorizer<SampleRole, SampleAttributes, Reason>({
      roles,
      load,
      rules: { page: { "*": ({ user, target, needs }) => (user === undefined ? needs("reader", target.id) : forbidden({ kind: "malformed" })) } },
    });
    const guest = Actor.anonymous("guest-1");
    expect(await ask(byEveryone, guest, "page:p", "read")).toMatchObject({ reason: { kind: "needsRole" } });
    access("a", "grantGroup", { group: "everyone", role: "reader" });
    expect(await ask(byEveryone, guest, "page:p", "read")).toEqual(allowed);
    expect(await ask(authorize, guest, "page:p", "write")).toMatchObject({ reason: { kind: "needsRole" } });
  });

  it("decides a command to an access by the grants it holds", async () => {
    const { authorize } = setup();
    expect(await ask(authorize, Actor.user("alice"), "access:a", "grant")).toEqual(allowed);
    expect(await ask(authorize, Actor.user("bob"), "access:a", "grant")).toMatchObject({ reason: { kind: "needsRole", scope: "a" } });
  });

  it("allows any command of the system actor", async () => {
    const { authorize } = setup();
    expect(await ask(authorize, Actor.system, "shelf:s", "x")).toEqual(allowed);
  });
});
