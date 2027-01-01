import { describe, expect, expectTypeOf, it } from "vitest";

import { combine } from "./combine";
import { on } from "./on";
import { revertible, type RevertByKind } from "./revertible";

type Shown = { kind: "shown"; label: string };
type Hidden = { kind: "hidden"; label: string };

const shown = on<Shown>()(({ apply }) => ({
  hid: apply<{ by: string }, Hidden>(({ state }) => ({ ...state, kind: "hidden" })),
  labeled: apply<{ label: string }>(({ state, event }) => ({ ...state, label: event.payload.label })),
}))((define) => ({
  hide: define.handle<{ by: string }, ["hid"]>()(({ command }) => ({ ok: true, events: [{ kind: "hid", payload: command.payload }] })),
  label: define.handle<{ label: string }, ["labeled"]>()(({ command }) => ({ ok: true, events: [{ kind: "labeled", payload: command.payload }] })),
}));
const hidden = on<Hidden>()(({ apply }) => ({
  showed: apply<{ at: number }, Shown>(({ state }) => ({ ...state, kind: "shown" })),
}))((define) => ({
  show: define.handle<{ at: number }, ["showed"]>()(({ command }) => ({ ok: true, events: [{ kind: "showed", payload: command.payload }] })),
}));
const entity = combine({ parts: { shown, hidden }, getKind: (state) => state.kind });

describe("revertible", () => {
  it("gives the entity what takes each event back, also by a command of another part", () => {
    const made = revertible(entity, {
      hid: () => [{ kind: "show", payload: { at: 0 } }],
      showed: () => undefined,
      labeled: ({ state }) => [{ kind: "label", payload: { label: state.label } }],
    });
    expect(made.handle).toBe(entity.handle);
    expect(made.revert.labeled({ state: { kind: "shown", label: "before" }, event: { payload: { label: "after" } } }))
      .toEqual([{ kind: "label", payload: { label: "before" } }]);
  });

  it("asks for every kind of event, with its state and payload", () => {
    type Revert = RevertByKind<typeof entity>;
    expectTypeOf<keyof Revert>().toEqualTypeOf<"hid" | "showed" | "labeled">();
    expectTypeOf<Parameters<Revert["showed"]>[0]>().toEqualTypeOf<{ state: Hidden; event: { payload: { at: number } } }>();
    // @ts-expect-error `showed` is missing
    revertible(entity, { hid: () => [], labeled: () => [] });
    // @ts-expect-error no command of that kind
    revertible(entity, { hid: () => [{ kind: "open", payload: {} }], showed: () => [], labeled: () => [] });
  });
});
