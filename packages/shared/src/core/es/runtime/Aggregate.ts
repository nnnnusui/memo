import type { StandardSchemaV1 } from "@/shared/type/struct/StandardSchema";

import { Facts, type StreamFacts } from "../Facts";

import type { AnyCommand, Target } from "./Command";
import type { AnyEvent, StoredEvent } from "./Event";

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
  /**
   * Checks what `handle` cannot, as it sees its own state only: what the command names in other aggregates, read by
   * `load`. The bus runs it after `authorize` and before `handle`, each time it handles the command, and refuses a
   * command it fails as `rejected`, as it does one `handle` fails. Replicas do not run it, as they may not hold the
   * other aggregates, so the server's answer settles such a command.
   */
  check?: (request: CheckRequest) => Promise<CheckResult>;
};

/** An aggregate as loaded from its stream: its state, and the facts of the stream. */
export type Loaded = { state: unknown; facts: StreamFacts };

export const Loaded = {
  /** A stream with no events. */
  empty: { state: undefined, facts: Facts.empty } as Loaded,
  /** `loaded` after `events`, the next ones of its stream. Without `aggregate` only the facts change. */
  fold: (aggregate: AnyAggregate | undefined, loaded: Loaded, events: readonly StoredEvent[]): Loaded => ({
    state: aggregate ? events.reduce<unknown>((state, event) => aggregate.apply(state, event), loaded.state) : loaded.state,
    facts: events.reduce(Facts.apply, loaded.facts),
  }),
};

/**
 * What `check` is given: the command, its target and the facts of the target's stream, such as who created it, and the
 * current state and facts of any aggregate.
 */
export type CheckRequest = {
  target: Target;
  command: AnyCommand;
  facts: StreamFacts;
  load: (target: Target) => Promise<Loaded>;
};

/** The answer of `check`: the command may be handled, or is refused with an error, as `handle` refuses one. */
export type CheckResult = { ok: true } | { ok: false; error: unknown };
