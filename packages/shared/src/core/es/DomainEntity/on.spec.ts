import type { DomainCommandMetadata } from "../DomainCommand";
import type { DomainEventMetadata } from "../DomainEvent";
import type { HandleResult } from "./Handle";
import { describe, expect, expectTypeOf, it } from "vitest";

import { on } from "./on";

type State = {
  count: number;
  label: string;
};

const createEntity = () => on<State>()((define) => ({
  incremented: define.apply<{ amount: number }, number>(({ state, event }) => state.count + event.payload.amount),
  reset: define.apply<{ reason: string }, string>(({ state, event }) => `${state.label}: ${event.payload.reason}`),
}))((define) => ({
  increment: define.handle<{ amount: number }, ["incremented"]>()(({ command }) => ({ ok: true, events: [{ kind: "incremented", payload: command.payload, metadata: {} }] })),
  reset: define.handle<{ reason: string }, ["reset"]>()(() => ({ ok: false, error: { kind: "reset-not-allowed" } })),
}));

describe("on", () => {
  it("contextually types apply handlers and dispatches events by kind", () => {
    const entity = createEntity();
    const state: State = { count: 3, label: "before" };
    const metadata = {} as DomainEventMetadata;

    const incremented = entity.apply(state, { kind: "incremented", payload: { amount: 4 }, metadata });
    const reset = entity.apply(state, { kind: "reset", payload: { reason: "manual" }, metadata });

    expectTypeOf(incremented).toEqualTypeOf<number>();
    expectTypeOf(reset).toEqualTypeOf<string>();
    expect(incremented).toBe(7);
    expect(reset).toBe("before: manual");
  });

  it("dispatches successful handle results by command kind", () => {
    const entity = createEntity();
    const state: State = { count: 3, label: "before" };
    const commandMetadata = {} as DomainCommandMetadata;

    const result = entity.handle(state, {
      kind: "increment",
      payload: { amount: 4 },
      metadata: commandMetadata,
    });

    expectTypeOf(result).toEqualTypeOf<
      HandleResult<
        [{ kind: "incremented"; payload: { amount: number } }],
        any
      >
    >();
    expect(result).toEqual({
      ok: true,
      events: [{ kind: "incremented", payload: { amount: 4 }, metadata: {} }],
    });
  });

  it("dispatches failed handle results by command kind", () => {
    const entity = createEntity();
    const state: State = { count: 3, label: "before" };
    const commandMetadata = {} as DomainCommandMetadata;

    const result = entity.handle(state, {
      kind: "reset",
      payload: { reason: "manual" },
      metadata: commandMetadata,
    });

    expectTypeOf(result).toEqualTypeOf<
      HandleResult<
        [{ kind: "reset"; payload: { reason: string } }],
        { kind: string }
      >
    >();
    expect(result).toEqual({ ok: false, error: { kind: "reset-not-allowed" } });
  });

  it("builds an entity that takes nothing, which throws on any command or event", () => {
    const entity = on<State>()(() => ({}))(() => ({}));
    const state: State = { count: 3, label: "before" };

    expectTypeOf(entity.handle).toEqualTypeOf<(state: unknown, input: unknown) => never>();
    expect(() => entity.handle(state, { kind: "reset", payload: {} }))
      .toThrow("No handler defined for command kind: reset");
  });
});
