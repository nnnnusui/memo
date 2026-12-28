import type { DomainEvent } from "@/shared/core/es/DomainEvent";

/**
 * `idempotencyKey` is derived from the process and its step, such as `<move>/place`, so that sending the command again
 * takes effect once.
 */
export type ProcessCommand = {
  target: { kind: string; id: string };
  idempotencyKey: string;
  kind: string;
  payload: unknown;
};

export type ProcessInput
  = | { kind: "event"; event: DomainEvent<string, unknown> }
    | { kind: "rejected"; idempotencyKey: string; correlationId: string; error: unknown };

export type ProcessManager<State> = {
  correlate: (input: ProcessInput) => string | undefined;
  step: (state: State | undefined, input: ProcessInput) => { state: State | undefined; commands: ProcessCommand[] };
};
