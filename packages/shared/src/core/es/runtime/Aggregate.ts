import type { StandardSchemaV1 } from "@/shared/type/struct/StandardSchema";

import { Facts, type StreamFacts } from "../Facts";

import type { AnyCommand, Target } from "./Command";
import type { AnyEvent, StoredEvent } from "./Event";

export type AnyAggregate = {
  handle: (
    state: any,
    command: AnyCommand,
  ) => { ok: true; events: { kind: string; payload: unknown }[] } | { ok: false; error: unknown };
  apply: (state: any, event: AnyEvent) => unknown;
  /** By the kind of the event, as `DomainEntity.revertible` has it. */
  revert?: Readonly<Record<string, (p: { state: any; event: { payload: any } }) => readonly { kind: string; payload: unknown }[] | undefined>>;
  validate?: StandardSchemaV1;
  /** Replicas do not run it, as they may not hold the other aggregates. */
  check?: (request: CheckRequest) => Promise<CheckResult>;
};

export type Loaded = { state: unknown; facts: StreamFacts };

export const Loaded = {
  empty: { state: undefined, facts: Facts.empty } as Loaded,
  /** `events` are the next ones of the stream. Without `aggregate`, only the facts change. */
  fold: (aggregate: AnyAggregate | undefined, loaded: Loaded, events: readonly StoredEvent[]): Loaded => ({
    state: aggregate ? events.reduce<unknown>((state, event) => aggregate.apply(state, event), loaded.state) : loaded.state,
    facts: events.reduce(Facts.apply, loaded.facts),
  }),
};

/** `facts` are those of the target's stream. */
export type CheckRequest = {
  target: Target;
  command: AnyCommand;
  facts: StreamFacts;
  load: (target: Target) => Promise<Loaded>;
};

export type CheckResult = { ok: true } | { ok: false; error: unknown };
