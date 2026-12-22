import { Actor } from "@/shared/core/es/Actor";
import { Command } from "@/shared/core/es/runtime/Command";
import type { ProcessCommand, ProcessInput, ProcessManager } from "@/shared/core/es/runtime/Process";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import type { CommandBus } from "./CommandBus";
import type { EventStore } from "../../infra/EventStore";

export type ProcessRunner<State> = {
  /** The state of the process with ID `id`. */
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
 * Inputs are handled one at a time, in the order they arrive. Process states are kept in memory for now; a durable
 * runner would store them, or rebuild them from the events of each correlation.
 */
export const createProcessRunner = <State>(p: {
  store: EventStore;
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

  const unsubscribe = p.store.subscribe((events) => {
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
