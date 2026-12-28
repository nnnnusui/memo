import { Actor } from "@/shared/core/es/Actor";
import { Command } from "@/shared/core/es/runtime/Command";
import type { ProcessCommand, ProcessInput, ProcessManager } from "@/shared/core/es/runtime/Process";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import type { CommandBus, DispatchResult } from "./CommandBus";
import type { EventFeed } from "../../infra/EventStore";

export type ProcessRunner<State> = {
  get: (id: string) => State | undefined;
  errors: () => readonly unknown[];
  idle: () => Promise<void>;
  stop: () => void;
};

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
 * For a process whose every later input comes from the commands it sent. Rejects when `send` does; run again from
 * `start`, it sends the same idempotency keys.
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
