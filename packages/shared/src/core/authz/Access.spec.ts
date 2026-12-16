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
  const open: [string, unknown] = ["open", { scope: "w", owner: "alice" }];

  it("opens with its first owner, and grants and revokes other roles", () => {
    const { state } = run([
      open,
      ["grant", { user: "bob", role: "editor" }],
      ["grant", { user: "carol", role: "viewer" }],
      ["revoke", { user: "carol" }],
    ]);
    expect(state).toEqual({ scope: "w", grants: { alice: "owner", bob: "editor" }, groups: {} });
  });

  it("keeps an owner: the last one can be neither demoted nor revoked", () => {
    expect(run([open, ["grant", { user: "alice", role: "editor" }]]).last).toEqual({
      ok: false, error: { kind: "lastOwner", user: "alice" },
    });
    expect(run([open, ["revoke", { user: "alice" }]]).last).toEqual({
      ok: false, error: { kind: "lastOwner", user: "alice" },
    });
    const handedOver = run([open, ["grant", { user: "bob", role: "owner" }], ["revoke", { user: "alice" }]]);
    expect(handedOver.state?.grants).toEqual({ bob: "owner" });
  });

  it("rejects revoking a user who holds no role", () => {
    expect(run([open, ["revoke", { user: "bob" }]]).last).toEqual({ ok: false, error: { kind: "notGranted", user: "bob" } });
  });

  it("grants roles to everyone and to signed-in users, apart from the users' grants, and revokes them", () => {
    const { state } = run([
      open,
      ["grantGroup", { group: "everyone", role: "viewer" }],
      ["grantGroup", { group: "signedIn", role: "editor" }],
      ["revokeGroup", { group: "everyone" }],
    ]);
    expect(state).toEqual({ scope: "w", grants: { alice: "owner" }, groups: { signedIn: "editor" } });
  });

  it("never makes a group an owner, and rejects an unknown group or one that holds no role", () => {
    expect(run([open, ["grantGroup", { group: "everyone", role: "owner" }]]).last).toEqual({
      ok: false, error: { kind: "groupOwner", group: "everyone" },
    });
    expect(run([open, ["grantGroup", { group: "admins", role: "viewer" }]]).last).toEqual({
      ok: false, error: { kind: "unknownGroup", group: "admins" },
    });
    expect(run([open, ["revokeGroup", { group: "signedIn" }]]).last).toEqual({
      ok: false, error: { kind: "groupNotGranted", group: "signedIn" },
    });
  });
});
