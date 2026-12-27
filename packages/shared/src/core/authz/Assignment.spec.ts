import { describe, expect, it } from "vitest";

import { DomainEvent } from "../es/DomainEvent";
import type { AnyAggregate } from "../es/runtime/Aggregate";
import { Command } from "../es/runtime/Command";
import { createAssignment } from "./Assignment";

const assignment = createAssignment<{ draft?: boolean }>() as unknown as AnyAggregate;

const run = (commands: readonly [string, unknown][]) => {
  let state: unknown;
  let last: ReturnType<typeof assignment.handle> | undefined;
  for (const [kind, payload] of commands) {
    last = assignment.handle(state, Command.create(kind, payload));
    if (!last.ok) break;
    for (const input of last.events) {
      const metadata = { id: DomainEvent.Id.from(crypto.randomUUID()), timestamp: DomainEvent.Timestamp.from(0) };
      state = assignment.apply(state, { ...input, metadata });
    }
  }
  return { state, last };
};

describe("Assignment", () => {
  const create: [string, unknown] = ["create", { access: "a", follows: "d", workspace: "w", attributes: { draft: true } }];

  it("is created with its ID, and follows another ID without changing the access it names", () => {
    const { state } = run([create, ["follow", { follows: "w", attributes: { draft: false } }]]);
    expect(state).toEqual({ access: "a", follows: "w", workspace: "w", attributes: { draft: false } });
  });

  it("names another access, telling the one it replaces", () => {
    const { state, last } = run([create, ["assign", { access: "b" }]]);
    expect(state).toMatchObject({ access: "b", follows: "d" });
    expect(last).toEqual({ ok: true, events: [{ kind: "reassigned", payload: { access: "b", from: "a" } }] });
  });

  it("refuses to replace an access it no longer names, and to name the one it names", () => {
    expect(run([create, ["assign", { access: "b" }], ["assign", { access: "c", from: "a" }]]).last).toEqual({
      ok: false, error: { kind: "notNamed", access: "a" },
    });
    expect(run([create, ["assign", { access: "a" }]]).last).toEqual({ ok: false, error: { kind: "alreadyNamed", access: "a" } });
  });
});
