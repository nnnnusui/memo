import type { DomainCommand, DomainCommandMetadata } from "../DomainCommand";
import type {
  HandleHkt,
  HandleParamsByKindFromHandle,
  HandleResult,
} from "./Handle";
import { describe, expectTypeOf, it } from "vitest";

import { FnFromParamsByKind } from "./type";

type IncrementParams = {
  state: { value: number };
  commandKind: "increment";
  commandPayload: { amount: number };
  resultEvents: [{ kind: "incremented"; payload: { amount: number } }];
  resultError: { kind: "increment-rejected" };
};

type ResetParams = {
  state: { value: number };
  commandKind: "reset";
  commandPayload: { reason: string };
  resultEvents: [{ kind: "reset"; payload: { reason: string } }];
  resultError: { kind: "reset-rejected" };
};

type HandleParamsByKind = {
  increment: IncrementParams;
  reset: ResetParams;
};

type HandleByKind = {
  increment: (
    state: IncrementParams["state"],
    command: DomainCommand<"increment", IncrementParams["commandPayload"]>,
  ) => HandleResult<IncrementParams["resultEvents"], IncrementParams["resultError"]>;
  reset: (
    state: ResetParams["state"],
    command: DomainCommand<"reset", ResetParams["commandPayload"]>,
  ) => HandleResult<ResetParams["resultEvents"], ResetParams["resultError"]>;
};

type ExpectedHandleParamsByKindFromHandle = {
  increment: IncrementParams;
  reset: ResetParams;
};

describe("HandleFromParamsByKind", () => {
  it("extracts parameter definitions from handlers by command kind", () => {
    expectTypeOf<HandleParamsByKindFromHandle<HandleByKind>>()
      .toEqualTypeOf<ExpectedHandleParamsByKindFromHandle>();
  });

  it("combines two parameter definitions into one Handle signature", () => {
    type CombinedHandle = FnFromParamsByKind<HandleHkt, HandleParamsByKind>;

    function handle(
      state: IncrementParams["state"],
      command: DomainCommand<"increment", IncrementParams["commandPayload"]>,
    ): HandleResult<IncrementParams["resultEvents"], IncrementParams["resultError"]>;
    function handle(
      state: ResetParams["state"],
      command: DomainCommand<"reset", ResetParams["commandPayload"]>,
    ): HandleResult<ResetParams["resultEvents"], ResetParams["resultError"]>;
    function handle(
      state: IncrementParams["state"] | ResetParams["state"],
      command:
        | DomainCommand<"increment", IncrementParams["commandPayload"]>
        | DomainCommand<"reset", ResetParams["commandPayload"]>,
    ): HandleResult<IncrementParams["resultEvents"], IncrementParams["resultError"]> | HandleResult<ResetParams["resultEvents"], ResetParams["resultError"]> {
      if (command.kind === "increment") {
        return { ok: true, events: [{ kind: "incremented", payload: command.payload }] };
      }
      return { ok: false, error: { kind: "reset-rejected" } };
    }

    const combinedHandle: CombinedHandle = handle;
    const metadata = {} as DomainCommandMetadata;

    expectTypeOf(combinedHandle({ value: 0 }, {
      kind: "increment",
      payload: { amount: 1 },
      metadata,
    })).toEqualTypeOf<HandleResult<IncrementParams["resultEvents"], IncrementParams["resultError"]>>();
    expectTypeOf(combinedHandle({ value: 0 }, {
      kind: "reset",
      payload: { reason: "manual" },
      metadata,
    })).toEqualTypeOf<HandleResult<ResetParams["resultEvents"], ResetParams["resultError"]>>();
  });
});
