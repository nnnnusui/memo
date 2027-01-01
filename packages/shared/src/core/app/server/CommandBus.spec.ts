import { describe, expect, it } from "vitest";

import { Actor } from "../../es/Actor";
import type { AnyAggregate } from "../../es/runtime/Aggregate";
import { Command, type AnyCommand } from "../../es/runtime/Command";
import type { StandardSchemaV1 } from "../../../type/struct/StandardSchema";
import { createMemoryEventStore } from "../../infra/EventStore";
import { createCommandBus } from "./CommandBus";

const [c, l] = ["0195f3a1-7c2e-7a10-9b3d-000000000001", "0195f3a1-7c2e-7a10-9b3d-000000000002"];

const counter: AnyAggregate = {
  handle: () => ({ ok: true, events: [{ kind: "added", payload: {} }] }),
  apply: (state: number | undefined) => (state ?? 0) + 1,
};

const recording = () => {
  const handled: AnyCommand[] = [];
  const aggregate: AnyAggregate = { ...counter, handle: (state, command) => (handled.push(command), counter.handle(state, command)) };
  return { handled, aggregate };
};

describe("createCommandBus authority", () => {
  it("writes `domainDefault` into the command's metadata when authorize passes it on, and drops what the sender wrote", async () => {
    const { handled, aggregate } = recording();
    let authority: "granted" | "domainDefault" = "domainDefault";
    const bus = createCommandBus({
      store: createMemoryEventStore(),
      aggregates: { counter: aggregate },
      authorize: async () => ({ ok: true, authority }),
    });
    const target = { kind: "counter", id: c };
    await bus.dispatch(target, Command.create("add", {}), Actor.user("bob"));
    authority = "granted";
    const claimed = Command.create("add", {});
    await bus.dispatch(target, { ...claimed, metadata: { ...claimed.metadata, authority: "domainDefault" } }, Actor.user("bob"));
    expect(handled.map((command) => command.metadata.authority)).toEqual(["domainDefault", undefined]);
  });
});

describe("createCommandBus effects", () => {
  it("sends the effects of each appended event as the system before it answers", async () => {
    const store = createMemoryEventStore();
    const bus = createCommandBus({
      store,
      aggregates: { counter, limit: counter },
      effects: (event) => (event.stream === `counter:${c}`
        ? [{ target: { kind: "limit", id: l }, command: Command.create("add", {}, { idempotencyKey: `${event.metadata.id}/limit` }) }]
        : []),
    });
    const result = await bus.dispatch({ kind: "counter", id: c }, Command.create("add", {}), Actor.user("bob"));
    expect(result).toMatchObject({ ok: true });
    const limit = await store.read(`limit:${l}`);
    expect(limit).toHaveLength(1);
    expect(limit[0]!.metadata.actor).toEqual(Actor.system);
  });
});

describe("createCommandBus metadata", () => {
  it("has the events tell what the command takes back, and nothing where it takes nothing back", async () => {
    const store = createMemoryEventStore();
    const bus = createCommandBus({ store, aggregates: { counter } });
    const target = { kind: "counter", id: c };
    await bus.dispatch(target, Command.create("add", {}, { correlationId: "flow" }), Actor.user("bob"));
    await bus.dispatch(target, Command.create("add", {}, { correlationId: "undo", reverts: "flow" }), Actor.user("bob"));
    const [first, second] = await store.read(`counter:${c}`);
    expect(first!.metadata).not.toHaveProperty("reverts");
    expect(second!.metadata).toMatchObject({ correlationId: "undo", reverts: "flow" });
  });
});

describe("createCommandBus with a validating aggregate", () => {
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
