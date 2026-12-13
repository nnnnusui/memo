import type { DomainCommandMetadata } from "../DomainCommand";
import type { DomainEventMetadata } from "../DomainEvent";
import { Arg0, TypeLambda1 } from "hkt-core";
import { describe, expect, expectTypeOf, it } from "vitest";

import { on } from "./on";
import { wrap } from "./wrap";

type State = {
  count: number;
  label: string;
};

type Wrapper<T> = {
  state: T;
};
interface WrapperHkt extends TypeLambda1 {
  return: Wrapper<Arg0<this>>;
}

const createWrappedEntity = () => {
  const entity = on<State>()(({ apply }) => ({
    incremented: apply<{ amount: number }, number>(({ state, event }) => state.count + event.payload.amount),
    reset: apply<{ reason: string }, string>(({ state, event }) => `${state.label}: ${event.payload.reason}`),
  }))((define) => ({
    increment: define.handle<{ amount: number }, ["incremented"]>()(({ command }) => ({ ok: true, events: [{ kind: "incremented", payload: command.payload, metadata: {} }] })),
    reset: define.handle<{ reason: string }, ["reset"]>()(() => ({ ok: false, error: { kind: "reset-not-allowed" } })),
  }));

  return wrap<WrapperHkt>()({
    entity,
    wrap: (state) => ({ state }),
    unwrap: (wrapped) => wrapped.state,
  });
};

describe("wrap", () => {
  it("wraps apply results", () => {
    const wrapped = createWrappedEntity();
    const state: State = { count: 3, label: "before" };
    const metadata = {} as DomainEventMetadata;

    const incremented = wrapped.apply({ state }, {
      kind: "incremented",
      payload: { amount: 4 },
      metadata,
    });
    const reset = wrapped.apply({ state }, {
      kind: "reset",
      payload: { reason: "manual" },
      metadata,
    });

    expectTypeOf(incremented).toEqualTypeOf<Wrapper<number>>();
    expectTypeOf(reset).toEqualTypeOf<Wrapper<string>>();
    expect(incremented).toEqual({ state: 7 });
    expect(reset).toEqual({ state: "before: manual" });
  });

  it("handles commands using the unwrapped state", () => {
    const wrapped = createWrappedEntity();
    const state: State = { count: 3, label: "before" };
    const metadata = {} as DomainCommandMetadata;

    const result = wrapped.handle({ state }, {
      kind: "increment",
      payload: { amount: 4 },
      metadata,
    });

    expectTypeOf(result).toExtend<
      | { ok: true; events: [{ kind: "incremented"; payload: { amount: number } }] }
      | { ok: false; error: unknown }
    >();
    expect(result).toEqual({
      ok: true,
      events: [{ kind: "incremented", payload: { amount: 4 }, metadata: {} }],
    });
  });
});
