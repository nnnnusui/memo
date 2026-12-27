import { Actor } from "@/shared/core/es/Actor";
import { Command } from "@/shared/core/es/runtime/Command";
import type { ProcessCommand, ProcessInput, ProcessManager } from "@/shared/core/es/runtime/Process";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import type { CommandBus, DispatchResult } from "./CommandBus";
import type { EventFeed } from "../../infra/EventStore";

export type ProcessRunner<State> = {
  get: (id: string) => State | undefined;
  /** Failures that stopped the handling of an input, such as a command that failed on every attempt. */
  errors: () => readonly unknown[];
  /** Resolves once every input received so far has been handled. */
  idle: () => Promise<void>;
  stop: () => void;
};

/**
 * Runs a process manager: feeds it every stored event, sends the commands it returns, and feeds back rejections. The
 * side effects of a process are all here, so the process itself stays a pure function.
 *
 * The commands are sent as the system actor: the command that started the process was checked when it was sent.
 *
 * Inputs are handled one at a time, in the order they arrive. Process states are kept in memory only.
 */
export const createProcessRunner = <State>(p: {
  feed: EventFeed;
  bus: CommandBus;
  process: ProcessManager<State>;
  maxAttempts?: number;
}): ProcessRunner<State> => {
  const states = new Map<string, State | undefined>();
  const errors: unknown[] = [];
  let queue = Promise.resolve();

  const send = async (command: ProcessCommand, correlationId: string, cause: StoredEvent | undefined) => {
    const created = Command.create(command.kind, command.payload, {
      idempotencyKey: command.idempotencyKey,
      correlationId,
      ...(cause ? { now: cause.metadata.timestamp } : {}),
    });
    for (let attempt = 1; ; attempt++) {
      try {
        const result = await p.bus.dispatch(command.target, created, Actor.system);
        if (!result.ok) {
          await handle({ kind: "rejected", idempotencyKey: command.idempotencyKey, correlationId, error: result.error });
        }
        return;
      } catch (error) {
        // A transport or store failure: the idempotency key makes a retry safe.
        if (attempt >= (p.maxAttempts ?? 3)) throw error;
      }
    }
  };

  const handle = async (input: ProcessInput): Promise<void> => {
    const id = p.process.correlate(input);
    if (id === undefined) return;
    const result = p.process.step(states.get(id), input);
    states.set(id, result.state);
    const cause = input.kind === "event" ? (input.event as StoredEvent) : undefined;
    for (const command of result.commands) await send(command, id, cause);
  };

  const unsubscribe = p.feed.subscribe((events) => {
    for (const event of events) {
      queue = queue.then(() => handle({ kind: "event", event })).catch((error: unknown) => {
        errors.push(error);
      });
    }
  });

  return {
    get: (id) => states.get(id),
    errors: () => errors,
    idle: async () => {
      // Handling an input can append events, which queue more inputs; wait until the queue stops growing.
      for (;;) {
        const current = queue;
        await current;
        if (current === queue) return;
      }
    },
    stop: unsubscribe,
  };
};

/**
 * Runs the process that `start` begins, if any, to its end: sends each command and gives the process the events or the
 * rejection it is answered with. For a process whose every later input comes from the commands it sent. Rejects when
 * `send` does; run again from `start`, it sends the same commands with the same idempotency keys, so nothing takes
 * effect twice.
 */
export const runProcess = async <State>(p: {
  process: ProcessManager<State>;
  start: StoredEvent;
  send: (command: ProcessCommand, correlationId: string) => Promise<DispatchResult>;
}): Promise<void> => {
  const inputs: ProcessInput[] = [{ kind: "event", event: p.start }];
  const id = p.process.correlate(inputs[0]!);
  if (id === undefined) return;
  let state: State | undefined;
  for (let input = inputs.shift(); input; input = inputs.shift()) {
    if (p.process.correlate(input) !== id) continue;
    const step = p.process.step(state, input);
    state = step.state;
    for (const command of step.commands) {
      const result = await p.send(command, id);
      if (result.ok) inputs.push(...result.events.map((event): ProcessInput => ({ kind: "event", event })));
      else inputs.push({ kind: "rejected", idempotencyKey: command.idempotencyKey, correlationId: id, error: result.error });
    }
  }
};
