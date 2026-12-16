import { describe, expect, it } from "vitest";

import { Actor } from "../../es/Actor";
import type { AnyAggregate } from "../../es/runtime/Aggregate";
import { Command } from "../../es/runtime/Command";
import type { StandardSchemaV1 } from "../../../type/struct/StandardSchema";
import { createMemoryEventStore } from "../../infra/EventStore";
import { createCommandBus } from "./CommandBus";

/** A counter whose `add` appends `added`. */
const counter: AnyAggregate = {
  handle: () => ({ ok: true, events: [{ kind: "added", payload: {} }] }),
  apply: (state: number | undefined) => (state ?? 0) + 1,
};

/**
 * A bus whose `authorize` allows while `allowed` holds, and waits for `gate` the first time it is asked, so that a
 * test can change what it reads while a decision is in flight. `version` stands for the access index.
 */
const setup = () => {
  const store = createMemoryEventStore();
  const access = { allowed: true, version: 0, asked: 0 };
  let open!: () => void;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  const bus = createCommandBus({
    store,
    aggregates: { counter },
    authorize: async () => {
      access.asked += 1;
      const allowed = access.allowed;
      if (access.asked === 1) await gate;
      return allowed ? { ok: true } : { ok: false, reason: "revoked" };
    },
    authorizationVersion: () => access.version,
  });
  const target = { kind: "counter", id: "c" };
  const dispatch = () => bus.dispatch(target, Command.create("add", {}), Actor.user("bob"));
  return { store, access, open, dispatch };
};

describe("createCommandBus with an authorization version", () => {
  it("decides again when access changes while a command is decided, and appends nothing once it is revoked", async () => {
    const { store, access, open, dispatch } = setup();
    const result = dispatch();
    access.allowed = false;
    access.version += 1;
    open();
    expect(await result).toEqual({ ok: false, error: { kind: "forbidden", reason: "revoked" } });
    expect(access.asked).toBe(2);
    expect(await store.read("counter:c")).toEqual([]);
  });

  it("appends on the second decision when access still allows the command", async () => {
    const { store, access, open, dispatch } = setup();
    const result = dispatch();
    access.version += 1;
    open();
    expect(await result).toMatchObject({ ok: true });
    expect(access.asked).toBe(2);
    expect(await store.read("counter:c")).toHaveLength(1);
  });

  it("decides once when access does not change", async () => {
    const { access, open, dispatch } = setup();
    open();
    expect(await dispatch()).toMatchObject({ ok: true });
    expect(access.asked).toBe(1);
  });

  it("gives up as contended when access changes at every decision", async () => {
    const { store, access, open } = setup();
    open();
    const bus = createCommandBus({
      store,
      aggregates: { counter },
      authorize: async () => ({ ok: true }),
      authorizationVersion: () => (access.version += 1),
    });
    const result = await bus.dispatch({ kind: "counter", id: "c" }, Command.create("add", {}), Actor.user("bob"));
    expect(result).toEqual({ ok: false, error: { kind: "contended", attempts: 8 } });
    expect(await store.read("counter:c")).toEqual([]);
  });
});

describe("createCommandBus with a validating aggregate", () => {
  /** A validator that accepts `add` only, refusing anything else at `kind`. */
  const validate: StandardSchemaV1 = {
    "~standard": {
      version: 1,
      vendor: "test",
      validate: (value) =>
        (value as { kind?: unknown }).kind === "add"
          ? { value }
          : { issues: [{ message: "expected \"add\"", path: ["kind"] }] },
    },
  };

  it("refuses an invalid command with its issues before asking authorize, and appends nothing", async () => {
    const store = createMemoryEventStore();
    let asked = 0;
    const bus = createCommandBus({
      store,
      aggregates: { counter: { ...counter, validate } },
      authorize: async () => {
        asked += 1;
        return { ok: true };
      },
    });
    const result = await bus.dispatch({ kind: "counter", id: "c" }, Command.create("remove", {}), Actor.user("bob"));
    expect(result).toEqual({ ok: false, error: { kind: "invalid", issues: ["kind: expected \"add\""] } });
    expect(asked).toBe(0);
    expect(await store.read("counter:c")).toEqual([]);
  });

  it("handles a valid command", async () => {
    const bus = createCommandBus({ store: createMemoryEventStore(), aggregates: { counter: { ...counter, validate } } });
    const result = await bus.dispatch({ kind: "counter", id: "c" }, Command.create("add", {}), Actor.user("bob"));
    expect(result).toMatchObject({ ok: true });
  });
});
