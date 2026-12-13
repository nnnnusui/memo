import type { DomainEvent, DomainEventMetadata } from "../DomainEvent";
import { describe, expectTypeOf, it } from "vitest";

import { ApplyHkt } from "./Apply";
import { FnFromParamsByKind } from "./type";

type IncrementParams = {
  state: { value: number };
  eventKind: "incremented";
  eventPayload: { amount: number };
  result: number;
};

type ResetParams = {
  state: { value: number };
  eventKind: "reset";
  eventPayload: { reason: string };
  result: string;
};

type ApplyParamsByKind = {
  increment: IncrementParams;
  reset: ResetParams;
};

describe("ApplyFromParamsByKind", () => {
  it("combines two parameter definitions into one Apply signature", () => {
    type CombinedApply = FnFromParamsByKind<ApplyHkt, ApplyParamsByKind>;

    function apply(state: IncrementParams["state"], event: DomainEvent<"incremented", IncrementParams["eventPayload"]>): number;
    function apply(state: ResetParams["state"], event: DomainEvent<"reset", ResetParams["eventPayload"]>): string;
    function apply(
      state: IncrementParams["state"] | ResetParams["state"],
      event: DomainEvent<"incremented", IncrementParams["eventPayload"]> | DomainEvent<"reset", ResetParams["eventPayload"]>,
    ): number | string {
      return event.kind === "incremented" ? state.value + event.payload.amount : event.payload.reason;
    }

    const combinedApply: CombinedApply = apply;
    const metadata = {} as DomainEventMetadata;

    expectTypeOf(combinedApply({ value: 0 }, {
      kind: "incremented",
      payload: { amount: 1 },
      metadata,
    })).toEqualTypeOf<number>();
    expectTypeOf(combinedApply({ value: 0 }, {
      kind: "reset",
      payload: { reason: "manual" },
      metadata,
    })).toEqualTypeOf<string>();
  });
});
