import type { DomainEvent } from "@/shared/core/es/DomainEvent";

/**
 * A command that a process wants sent: the target aggregate, and the command without metadata. `id` is derived from
 * the process and its step, so sending it again is recognized as the same command.
 */
export type ProcessCommand = {
  target: { kind: string; id: string };
  id: string;
  kind: string;
  payload: unknown;
};

/** What a process reacts to: an event, or the rejection of a command it sent. */
export type ProcessInput
  = | { kind: "event"; event: DomainEvent<string, unknown> }
    | { kind: "rejected"; commandId: string; error: unknown };

/** A pure process manager, such as `CrossSectionMove` in `@/core/domain`. */
export type ProcessManager<State> = {
  correlate: (input: ProcessInput) => string | undefined;
  step: (state: State | undefined, input: ProcessInput) => { state: State | undefined; commands: ProcessCommand[] };
};
