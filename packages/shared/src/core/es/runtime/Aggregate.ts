import type { StandardSchemaV1 } from "@/shared/type/struct/StandardSchema";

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
  /**
   * Validates a command sent to the aggregate, whole: its kind, payload and metadata. The bus runs it on every
   * command before anything reads the command, since a command from the network holds whatever its sender wrote.
   */
  validate?: StandardSchemaV1;
};
