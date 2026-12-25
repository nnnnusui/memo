import { describe, expect, it } from "vitest";

import { Actor } from "../../es/Actor";
import type { AnyAggregate } from "../../es/runtime/Aggregate";
import { Command, type AnyCommand } from "../../es/runtime/Command";
import type { StandardSchemaV1 } from "../../../type/struct/StandardSchema";
import { createMemoryEventStore } from "../../infra/EventStore";
import { createCommandBus } from "./CommandBus";

/** The IDs of the counter and the limit that the tests send commands to. */
const [c, l] = ["0195f3a1-7c2e-7a10-9b3d-000000000001", "0195f3a1-7c2e-7a10-9b3d-000000000002"];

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
  const target = { kind: "counter", id: c };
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
    expect(await store.read(`counter:${c}`)).toEqual([]);
  });

  it("appends on the second decision when access still allows the command", async () => {
    const { store, access, open, dispatch } = setup();
    const result = dispatch();
    access.version += 1;
    open();
    expect(await result).toMatchObject({ ok: true });
    expect(access.asked).toBe(2);
    expect(await store.read(`counter:${c}`)).toHaveLength(1);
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
    const result = await bus.dispatch({ kind: "counter", id: c }, Command.create("add", {}), Actor.user("bob"));
    expect(result).toEqual({ ok: false, error: { kind: "contended", attempts: 8 } });
    expect(await store.read(`counter:${c}`)).toEqual([]);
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
    const result = await bus.dispatch({ kind: "counter", id: c }, Command.create("remove", {}), Actor.user("bob"));
    expect(result).toEqual({ ok: false, error: { kind: "invalid", issues: ["kind: expected \"add\""] } });
    expect(asked).toBe(0);
    expect(await store.read(`counter:${c}`)).toEqual([]);
  });

  it("refuses a target whose ID is not a UUID, as no validator of a payload sees it", async () => {
    const store = createMemoryEventStore();
    const bus = createCommandBus({ store, aggregates: { counter: { ...counter, validate } } });
    const result = await bus.dispatch({ kind: "counter", id: "c" }, Command.create("add", {}), Actor.user("bob"));
    expect(result).toEqual({ ok: false, error: { kind: "invalid", issues: ["target.id: expected a UUID, got c"] } });
    expect(await store.read("counter:c")).toEqual([]);
  });

  it("refuses a command ID that is not a UUID from any actor, the system included", async () => {
    const bus = createCommandBus({ store: createMemoryEventStore(), aggregates: { counter } });
    const add = Command.create("add", {});
    const named = { ...add, metadata: { ...add.metadata, id: `${c}/place` } } as AnyCommand;
    for (const actor of [Actor.user("bob"), Actor.system]) {
      expect(await bus.dispatch({ kind: "counter", id: c }, named, actor)).toEqual({
        ok: false, error: { kind: "invalid", issues: [`metadata.id: expected a UUID, got ${c}/place`] },
      });
    }
  });

  it("handles a valid command", async () => {
    const bus = createCommandBus({ store: createMemoryEventStore(), aggregates: { counter: { ...counter, validate } } });
    const result = await bus.dispatch({ kind: "counter", id: c }, Command.create("add", {}), Actor.user("bob"));
    expect(result).toMatchObject({ ok: true });
  });
});

describe("command bus idempotency", () => {
  it("answers a command with a key its actor already used with the events it led to, and appends nothing more", async () => {
    const store = createMemoryEventStore();
    const bus = createCommandBus({ store, aggregates: { counter } });
    const send = (actor: Actor) => bus.dispatch({ kind: "counter", id: c }, Command.create("add", {}, { idempotencyKey: "k" }), actor);
    const first = await send(Actor.system);
    const again = await send(Actor.system);
    expect(again).toEqual(first);
    expect(await store.read(`counter:${c}`)).toHaveLength(1);
    expect((await store.read(`counter:${c}`))[0]?.metadata.idempotencyKey).toBe("k");
  });

  it("matches a key among the commands of the same actor only, so another's use of it neither blocks nor answers it", async () => {
    const store = createMemoryEventStore();
    const bus = createCommandBus({ store, aggregates: { counter } });
    const send = (actor: Actor) => bus.dispatch({ kind: "counter", id: c }, Command.create("add", {}, { idempotencyKey: "k" }), actor);
    await send(Actor.user("mallory"));
    const system = await send(Actor.system);
    expect(system).toMatchObject({ ok: true, events: [{ revision: 2, metadata: { actor: Actor.system } }] });
    expect(await store.read(`counter:${c}`)).toHaveLength(2);
  });

  it("takes a command without a key into effect each time it is sent", async () => {
    const store = createMemoryEventStore();
    const bus = createCommandBus({ store, aggregates: { counter } });
    const add = Command.create("add", {});
    await bus.dispatch({ kind: "counter", id: c }, add, Actor.user("bob"));
    await bus.dispatch({ kind: "counter", id: c }, add, Actor.user("bob"));
    expect(await store.read(`counter:${c}`)).toHaveLength(2);
  });
});

describe("command bus check", () => {
  /** A counter that adds only while it is below the `limit` counter, which `check` reads. */
  const bounded: AnyAggregate = {
    ...counter,
    check: async ({ target, load }) => {
      const [own, limit] = [await load(target), await load({ kind: "limit", id: l })];
      return ((own.state as number | undefined) ?? 0) < ((limit.state as number | undefined) ?? 0)
        ? { ok: true }
        : { ok: false, error: { kind: "overLimit" } };
    },
  };

  it("refuses as rejected a command that its aggregate's check fails, after authorize, and appends nothing", async () => {
    const store = createMemoryEventStore();
    const order: string[] = [];
    const bus = createCommandBus({
      store,
      aggregates: { counter: { ...bounded, check: async (request) => (order.push("check"), bounded.check!(request)) }, limit: counter },
      authorize: async () => (order.push("authorize"), { ok: true }),
    });
    const add = () => bus.dispatch({ kind: "counter", id: c }, Command.create("add", {}), Actor.user("bob"));
    expect(await add()).toEqual({ ok: false, error: { kind: "rejected", error: { kind: "overLimit" } } });
    expect(order).toEqual(["authorize", "check"]);
    expect(await store.read(`counter:${c}`)).toEqual([]);

    await bus.dispatch({ kind: "limit", id: l }, Command.create("add", {}), Actor.system);
    expect(await add()).toMatchObject({ ok: true });
  });

  it("gives the check the facts of the target's stream: who created it and who changed it last", async () => {
    const seen: unknown[] = [];
    const bus = createCommandBus({
      store: createMemoryEventStore(),
      aggregates: { counter: { ...counter, check: async ({ facts }) => (seen.push(facts), { ok: true }) } },
      now: () => 5,
    });
    const add = (actor: Actor) => bus.dispatch({ kind: "counter", id: c }, Command.create("add", {}), actor);
    await add(Actor.user("alice"));
    await add(Actor.user("bob"));
    await add(Actor.user("carol"));
    expect(seen.at(-1)).toEqual({
      revision: 2,
      created: { actor: Actor.user("alice"), at: 5 },
      updated: { actor: Actor.user("bob"), at: 5 },
    });
  });
});
