import { describe, expect, it } from "vitest";

import { DomainEvent } from "../es/DomainEvent";
import type { AnyAggregate } from "../es/runtime/Aggregate";
import { Command } from "../es/runtime/Command";
import { createAccess, type AccessState } from "./Access";

const access = createAccess<"viewer" | "editor" | "owner">("owner") as unknown as AnyAggregate;

/** Handles each command on the state the previous ones left, as the bus would, and returns the last result. */
const run = (commands: readonly [string, unknown][]) => {
  let state: unknown;
  let last: ReturnType<typeof access.handle> | undefined;
  for (const [kind, payload] of commands) {
    last = access.handle(state, Command.create(kind, payload));
    if (!last.ok) break;
    for (const input of last.events) {
      const metadata = { id: DomainEvent.Id.from(crypto.randomUUID()), timestamp: DomainEvent.Timestamp.from(0) };
      state = access.apply(state, { ...input, metadata });
    }
  }
  return { state: state as AccessState<string> | undefined, last };
};

describe("Access", () => {
  const attach: [string, unknown] = ["attach", { scope: "w", kind: "workspace" }];
  const open: [string, unknown] = ["open", { scope: "w", owner: "alice" }];
  const opened = (rest: readonly [string, unknown][]) => run([attach, open, ...rest]);

  it("is attached with its kind and parent, and moved to another parent with its attributes", () => {
    const { state } = run([
      ["attach", { scope: "c", kind: "referent", parent: "d", attributes: { referentKind: "comment" } }],
      ["reparent", { parent: "w", attributes: { referentKind: "topic" } }],
    ]);
    expect(state).toEqual({
      scope: "c", kind: "referent", parent: "w", attributes: { referentKind: "topic" }, opened: false, grants: {}, groups: {},
    });
  });

  it("grants nothing until it is opened, and is opened once", () => {
    expect(run([attach, ["grant", { user: "bob", role: "editor" }]]).last).toEqual({ ok: false, error: { kind: "notOpened" } });
    expect(opened([open]).last).toEqual({ ok: false, error: { kind: "alreadyOpened" } });
  });

  it("opens with its first owner, and grants and revokes other roles", () => {
    const { state } = opened([
      ["grant", { user: "bob", role: "editor" }],
      ["grant", { user: "carol", role: "viewer" }],
      ["revoke", { user: "carol" }],
    ]);
    expect(state).toMatchObject({ opened: true, grants: { alice: "owner", bob: "editor" }, groups: {} });
  });

  it("keeps an owner: the last one can be neither demoted nor revoked", () => {
    expect(opened([["grant", { user: "alice", role: "editor" }]]).last).toEqual({
      ok: false, error: { kind: "lastOwner", user: "alice" },
    });
    expect(opened([["revoke", { user: "alice" }]]).last).toEqual({
      ok: false, error: { kind: "lastOwner", user: "alice" },
    });
    const handedOver = opened([["grant", { user: "bob", role: "owner" }], ["revoke", { user: "alice" }]]);
    expect(handedOver.state?.grants).toEqual({ bob: "owner" });
  });

  it("rejects revoking a user who holds no role", () => {
    expect(opened([["revoke", { user: "bob" }]]).last).toEqual({ ok: false, error: { kind: "notGranted", user: "bob" } });
  });

  it("grants roles to everyone and to signed-in users, apart from the users' grants, and revokes them", () => {
    const { state } = opened([
      ["grantGroup", { group: "everyone", role: "viewer" }],
      ["grantGroup", { group: "signedIn", role: "editor" }],
      ["revokeGroup", { group: "everyone" }],
    ]);
    expect(state).toMatchObject({ grants: { alice: "owner" }, groups: { signedIn: "editor" } });
  });

  it("never makes a group an owner, and rejects an unknown group or one that holds no role", () => {
    expect(opened([["grantGroup", { group: "everyone", role: "owner" }]]).last).toEqual({
      ok: false, error: { kind: "groupOwner", group: "everyone" },
    });
    expect(opened([["grantGroup", { group: "admins", role: "viewer" }]]).last).toEqual({
      ok: false, error: { kind: "unknownGroup", group: "admins" },
    });
    expect(opened([["revokeGroup", { group: "signedIn" }]]).last).toEqual({
      ok: false, error: { kind: "groupNotGranted", group: "signedIn" },
    });
  });
});
