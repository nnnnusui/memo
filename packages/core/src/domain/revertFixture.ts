import type { AnyAggregate } from "@/shared/core/es/runtime/Aggregate";
import { Command } from "@/shared/core/es/runtime/Command";
import type { AnyEvent } from "@/shared/core/es/runtime/Event";

type Step = { kind: string; payload: unknown };

/** For specs. Throws when a command is refused or cannot be taken back. `undo` is in the order to send it. */
export const doStep = (aggregate: AnyAggregate, before: unknown, steps: readonly Step[]): { state: unknown; undo: Step[] } => {
  let state = before;
  let undo: Step[] = [];
  for (const { kind, payload } of steps) {
    const result = aggregate.handle(state, Command.create(kind, payload));
    if (!result.ok) throw new Error(JSON.stringify(result.error));
    for (const event of result.events) {
      const reverting = aggregate.revert?.[event.kind]?.({ state, event });
      if (!reverting) throw new Error(`${event.kind} cannot be taken back`);
      undo = [...reverting, ...undo];
      state = aggregate.apply(state, event as AnyEvent);
    }
  }
  return { state, undo };
};
