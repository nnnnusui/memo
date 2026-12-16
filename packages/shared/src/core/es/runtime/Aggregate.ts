import type { AnyCommand } from "./Command";
import type { AnyEvent } from "./Event";

/**
 * An aggregate as the bus and the replicas see it: the `handle` and `apply` of a domain entity, with the state left
 * untyped. Each aggregate in `@/core/domain` fits this.
 */
export type AnyAggregate = {
  handle: (
    state: any,
    command: AnyCommand,
  ) => { ok: true; events: { kind: string; payload: unknown }[] } | { ok: false; error: unknown };
  apply: (state: any, event: AnyEvent) => unknown;
};
