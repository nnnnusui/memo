import type { DomainCommand, DomainCommandMetadata } from "../DomainCommand";
import type { DomainEvent, DomainEventMetadata } from "../DomainEvent";
import type {
  ApplyParamsByKindCombined,
  DomainEntityCombined,
  HandleParamsByKindCombined,
} from "./combine";
import { describe, expect, expectTypeOf, it } from "vitest";

import { EmptyObject } from "@/shared/type/utility/EmptyObject";
import { combine } from "./combine";
import { HandleResult } from "./Handle";
import { on } from "./on";

type SampleInactive = { kind: "inactive"; label: string };
type SampleActive = { kind: "active"; label: string };

const createInactiveEntity = () => on<SampleInactive>()(({ apply }) => ({
  activated: apply<EmptyObject, SampleActive>(({ state }) => ({ ...state, kind: "active" })),
  labelUpdated: apply<{ label: string }>(({ state, event }) => ({ ...state, label: event.payload.label })),
}))((define) => ({
  activate: define.handle<EmptyObject, ["activated"]>()(({ command }) => ({
    ok: true,
    events: [{ kind: "activated", payload: command.payload }],
  })),
  updateLabel: define.handle<{ label: string }, ["labelUpdated"]>()(({ command }) => ({
    ok: true,
    events: [{ kind: "labelUpdated", payload: command.payload }],
  })),
}));

const createActiveEntity = () => on<SampleActive>()(({ apply }) => ({
  deactivated: apply<EmptyObject, SampleInactive>(({ state }) => ({ ...state, kind: "inactive" })),
}))((define) => ({
  deactivate: define.handle<EmptyObject, ["deactivated"]>()(({ command }) => ({
    ok: true,
    events: [{ kind: "deactivated", payload: command.payload }],
  })),
}));

const createCombinedEntity = () => combine({
  parts: {
    inactive: createInactiveEntity(),
    active: createActiveEntity(),
  },
  getKind: (state) => state.kind,
});

type SampleCombinedEntity = DomainEntityCombined<{
  inactive: ReturnType<typeof createInactiveEntity>;
  active: ReturnType<typeof createActiveEntity>;
}>;

type SampleAtomMap = {
  inactive: ReturnType<typeof createInactiveEntity>;
  active: ReturnType<typeof createActiveEntity>;
};

type ExpectedApplyParamsByKindCombined = {
  activated: {
    state: SampleInactive;
    eventKind: "activated";
    eventPayload: EmptyObject;
    result: SampleActive;
  };
  labelUpdated: {
    state: SampleInactive;
    eventKind: "labelUpdated";
    eventPayload: { label: string };
    result: SampleInactive;
  };
  deactivated: {
    state: SampleActive;
    eventKind: "deactivated";
    eventPayload: EmptyObject;
    result: SampleInactive;
  };
};

type ExpectedHandleParamsByKindCombined = {
  activate: {
    state: SampleInactive;
    commandKind: "activate";
    commandPayload: EmptyObject;
    resultEvents: [{ kind: "activated"; payload: EmptyObject }];
    resultError: any;
  };
  updateLabel: {
    state: SampleInactive;
    commandKind: "updateLabel";
    commandPayload: { label: string };
    resultEvents: [{ kind: "labelUpdated"; payload: { label: string } }];
    resultError: any;
  };
  deactivate: {
    state: SampleActive;
    commandKind: "deactivate";
    commandPayload: EmptyObject;
    resultEvents: [{ kind: "deactivated"; payload: EmptyObject }];
    resultError: any;
  };
};

type ExpectedCombinedApply
  = & ((state: SampleInactive, event: DomainEvent<"activated", EmptyObject>) => SampleActive)
  & ((state: SampleInactive, event: DomainEvent<"labelUpdated", { label: string }>) => SampleInactive)
  & ((state: SampleActive, event: DomainEvent<"deactivated", EmptyObject>) => SampleInactive);

type ExpectedCombinedHandle
  = & ((state: SampleInactive, command: DomainCommand<"activate", EmptyObject>) => HandleResult<[{ kind: "activated"; payload: EmptyObject }], any>)
  & ((state: SampleInactive, command: DomainCommand<"updateLabel", { label: string }>) => HandleResult<[{ kind: "labelUpdated"; payload: { label: string } }], any>)
  & ((state: SampleActive, command: DomainCommand<"deactivate", EmptyObject>) => HandleResult<[{ kind: "deactivated"; payload: EmptyObject }], any>);

describe("combine", () => {
  it("combines apply parameter maps from all parts", () => {
    expectTypeOf<ApplyParamsByKindCombined<SampleAtomMap>>()
      .toEqualTypeOf<ExpectedApplyParamsByKindCombined>();
  });

  it("combines handle parameter maps from all parts", () => {
    expectTypeOf<HandleParamsByKindCombined<SampleAtomMap>>()
      .toEqualTypeOf<ExpectedHandleParamsByKindCombined>();
  });

  it("preserves all part signatures in DomainEntityCombined", () => {
    expectTypeOf<SampleCombinedEntity["apply"]>().toEqualTypeOf<ExpectedCombinedApply>();
    expectTypeOf<SampleCombinedEntity["handle"]>().toEqualTypeOf<ExpectedCombinedHandle>();
  });

  it("preserves each part's signatures in DomainEntityCombined", () => {
    const entity: SampleCombinedEntity = createCombinedEntity();
    const eventMetadata = {} as DomainEventMetadata;
    const commandMetadata = {} as DomainCommandMetadata;

    expectTypeOf(entity.apply(
      { kind: "inactive", label: "sleeping" },
      { kind: "activated", payload: {}, metadata: eventMetadata },
    )).toEqualTypeOf<SampleActive>();
    expectTypeOf(entity.apply(
      { kind: "active", label: "working" },
      { kind: "deactivated", payload: {}, metadata: eventMetadata },
    )).toEqualTypeOf<SampleInactive>();

    expectTypeOf(entity.handle(
      { kind: "inactive", label: "sleeping" },
      { kind: "activate", payload: {}, metadata: commandMetadata },
    )).toEqualTypeOf<HandleResult<[{ kind: "activated"; payload: EmptyObject }], any>>();
    expectTypeOf(entity.handle(
      { kind: "active", label: "working" },
      { kind: "deactivate", payload: {}, metadata: commandMetadata },
    )).toEqualTypeOf<HandleResult<[{ kind: "deactivated"; payload: EmptyObject }], any>>();
  });

  it("dispatches apply to the part selected by the state kind", () => {
    const entity = createCombinedEntity();
    const metadata = {} as DomainEventMetadata;
    const activatedResult = entity.apply(
      { kind: "inactive", label: "sleeping" },
      { kind: "activated", payload: {}, metadata },
    );
    const deactivatedResult = entity.apply(
      { kind: "active", label: "working" },
      { kind: "deactivated", payload: {}, metadata },
    );

    expectTypeOf(activatedResult).toEqualTypeOf<SampleActive>();
    expectTypeOf(deactivatedResult).toEqualTypeOf<SampleInactive>();
    expect(activatedResult).toEqual({ kind: "active", label: "sleeping" });
    expect(deactivatedResult).toEqual({ kind: "inactive", label: "working" });
  });

  it("dispatches handle to the part selected by the state kind", () => {
    const entity = createCombinedEntity();
    const metadata = {} as DomainCommandMetadata;
    const inactiveResult = entity.handle(
      { kind: "inactive", label: "sleeping" },
      { kind: "activate", payload: {}, metadata },
    );
    const activeResult = entity.handle(
      { kind: "active", label: "working" },
      { kind: "deactivate", payload: {}, metadata },
    );

    expectTypeOf(inactiveResult).toEqualTypeOf<HandleResult<[{ kind: "activated"; payload: EmptyObject }], any>>();
    expectTypeOf(activeResult).toEqualTypeOf<HandleResult<[{ kind: "deactivated"; payload: EmptyObject }], any>>();
    expect(inactiveResult).toEqual({
      ok: true,
      events: [{ kind: "activated", payload: {} }],
    });
    expect(activeResult).toEqual({
      ok: true,
      events: [{ kind: "deactivated", payload: {} }],
    });
  });
});
