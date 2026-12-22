import type { DomainEvent } from "@/shared/core/es/DomainEvent";

/**
 * A command that a process wants sent: the target aggregate, and the command without metadata. `idempotencyKey` is
 * derived from the process and its step, such as `<move>/place`, so sending it again, or sending it from a process
 * rebuilt from the events, takes effect once; the command's ID is new each time it is sent.
 */
export type ProcessCommand = {
  target: { kind: string; id: string };
  idempotencyKey: string;
  kind: string;
  payload: unknown;
};

/**
 * What a process reacts to: an event, or the rejection of a command it sent, by its idempotency key and the
 * correlation ID of the process that sent it.
 */
export type ProcessInput
  = | { kind: "event"; event: DomainEvent<string, unknown> }
    | { kind: "rejected"; idempotencyKey: string; correlationId: string; error: unknown };

/** A pure process manager, such as `CrossChunkMove` in `@/core/domain`. */
export type ProcessManager<State> = {
  correlate: (input: ProcessInput) => string | undefined;
  step: (state: State | undefined, input: ProcessInput) => { state: State | undefined; commands: ProcessCommand[] };
};
