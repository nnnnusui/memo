import { Actor } from "@/shared/core/es/Actor";
import { DomainEvent } from "@/shared/core/es/DomainEvent";
import { Facts } from "@/shared/core/es/Facts";
import type { AnyAggregate, Loaded } from "@/shared/core/es/runtime/Aggregate";
import { streamOf, type AnyCommand, type Target } from "@/shared/core/es/runtime/Command";
import type { AnyEvent, StoredEvent } from "@/shared/core/es/runtime/Event";
import { uuidv7 } from "@/shared/fn/uuidv7";
import { Id } from "@/shared/type/struct/Id";
import { StandardSchema } from "@/shared/type/struct/StandardSchema";

import type { EventStore } from "../../infra/EventStore";

export type BusError
  = | { kind: "unknownAggregate"; aggregate: string }
    | { kind: "invalid"; issues: string[] }
    | { kind: "unsupportedCommand"; command: string; message: string }
    | { kind: "revisionMismatch"; expected: number; actual: number }
    | { kind: "rejected"; error: unknown }
    | { kind: "forbidden"; reason: unknown }
    | { kind: "contended"; attempts: number };

/** What `authorize` is asked: whether `actor` may send `command` to `target`. */
export type AuthorizeRequest = { actor: Actor; target: Target; command: AnyCommand };

/** The answer of `authorize`: allowed, or forbidden with a reason to show. */
export type Authorization = { ok: true } | { ok: false; reason: unknown };

export type DispatchResult = { ok: true; events: StoredEvent[] } | { ok: false; error: BusError };

export type CommandBus = {
  /** Handles `command` on `target` as sent by `actor`, which the caller takes from the connection. */
  dispatch: (target: Target, command: AnyCommand, actor: Actor) => Promise<DispatchResult>;
  /** The current state of `target` and the facts of its stream, built from its events. */
  load: (target: Target) => Promise<Loaded>;
};

/**
 * Accepts commands for the server: loads the aggregate, handles the command, and appends the resulting events.
 *
 * - The target's ID and the command's ID must be UUIDs, as every ID is (see `Id.is`). The aggregate's `validate`,
 *   when it has one, checks the command next, which holds every other ID: an invalid command is answered with `invalid` and the issues as lines. Nothing else reads a command before, as `authorize` reads its payload.
 * - `authorize`, when given, is asked next, before anything else is read: a command it forbids is answered with
 *   `forbidden`, even when it was accepted before, so retrying reveals nothing to an actor who may not send it.
 * - `authorizationVersion`, when given, changes whenever what `authorize` reads changes, such as the access index.
 *   Just before appending, the bus compares it with the version the decision was made on, and decides again when
 *   they differ, so events are appended only on a decision that has taken in every event stored before them. The
 *   comparison and the call to `append` run in one turn; a store that awaits before it appends must make the same
 *   check inside its append. After `maxAttempts` decisions in a row the command fails as `contended`.
 * - A command with an `idempotencyKey` that the target's stream already holds, in the events of a command from the
 *   same actor, is answered with those events, so a command sent again takes effect once. Only the same actor
 *   matches, the system included, so a key another actor used first neither blocks nor answers the command.
 * - The aggregate's `check`, when it has one, is asked next, on every attempt, and a command it fails is answered with
 *   `rejected`, as one that `handle` refuses.
 * - A command with `expectedRevision` is rejected unless the aggregate is at that revision. Text commands leave it
 *   out, since they refer to characters by ID and stay valid when other commands are accepted first.
 * - When another writer appends first, the command is handled again on the new state.
 * - `actor` replaces whatever actor the command's metadata names, and is written into the metadata of its events.
 */
/** How many times in a row a command is decided before it fails as contended. */
const maxAttempts = 8;

export const createCommandBus = (p: {
  store: EventStore;
  aggregates: Readonly<Record<string, AnyAggregate>>;
  authorize?: (request: AuthorizeRequest) => Promise<Authorization>;
  authorizationVersion?: () => unknown;
  now?: () => number;
}): CommandBus => {
  const now = p.now ?? Date.now;
  const authorizationVersion = p.authorizationVersion ?? (() => undefined);

  const load = async (target: Target) => {
    const aggregate = p.aggregates[target.kind];
    const events = await p.store.read(streamOf(target));
    const state = aggregate ? events.reduce<unknown>((s, e) => aggregate.apply(s, e), undefined) : undefined;
    return { state, facts: events.reduce(Facts.apply, Facts.empty), events };
  };

  /** `target` as `check` and the bus's callers see it, without its events. */
  const loaded = async (target: Target): Promise<Loaded> => {
    const { state, facts } = await load(target);
    return { state, facts };
  };

  const dispatch = async (target: Target, sent: AnyCommand, actor: Actor): Promise<DispatchResult> => {
    const command: AnyCommand = { ...sent, metadata: { ...sent.metadata, actor } };
    const aggregate = p.aggregates[target.kind];
    if (!aggregate) return { ok: false, error: { kind: "unknownAggregate", aggregate: target.kind } };
    if (!Id.is(target.id)) return { ok: false, error: { kind: "invalid", issues: [`target.id: expected a UUID, got ${target.id}`] } };
    if (!Id.is(command.metadata.id)) {
      return { ok: false, error: { kind: "invalid", issues: [`metadata.id: expected a UUID, got ${command.metadata.id}`] } };
    }
    if (aggregate.validate) {
      const issues = await StandardSchema.issuesOf(aggregate.validate, command);
      if (issues.length > 0) return { ok: false, error: { kind: "invalid", issues } };
    }
    const authorize = p.authorize;
    /** Decides the command, and returns the authorization version decided on, or the error that forbids it. */
    const decide = async (): Promise<{ ok: true; on: unknown } | { ok: false; error: BusError }> => {
      const on = authorizationVersion();
      if (!authorize) return { ok: true, on };
      const authorization = await authorize({ actor, target, command });
      return authorization.ok ? { ok: true, on } : { ok: false, error: { kind: "forbidden", reason: authorization.reason } };
    };

    let decision = await decide();
    if (!decision.ok) return decision;
    for (let attempts = 1; ; ) {
      const { state, facts, events: past } = await load(target);
      const streamRevision = facts.revision;
      const key = command.metadata.idempotencyKey;
      const done = key === undefined
        ? []
        : past.filter((event) => event.metadata.idempotencyKey === key && Actor.is(event.metadata.actor, actor));
      if (done.length > 0) return { ok: true, events: done };

      if (aggregate.check) {
        const checked = await aggregate.check({ target, command, facts, load: loaded });
        if (!checked.ok) return { ok: false, error: { kind: "rejected", error: checked.error } };
      }

      const expected = command.metadata.expectedRevision;
      if (expected !== undefined && expected !== streamRevision) {
        return { ok: false, error: { kind: "revisionMismatch", expected, actual: streamRevision } };
      }

      let result: ReturnType<AnyAggregate["handle"]>;
      try {
        result = aggregate.handle(state, command);
      } catch (error) {
        // The domain throws when no handler exists for the command in the current state, such as editing a text chunk
        // that was never created.
        const message = error instanceof Error ? error.message : String(error);
        return { ok: false, error: { kind: "unsupportedCommand", command: command.kind, message } };
      }
      if (!result.ok) return { ok: false, error: { kind: "rejected", error: result.error } };

      const events: AnyEvent[] = result.events.map((input) => ({
        ...input,
        metadata: {
          id: DomainEvent.Id.from(uuidv7()),
          timestamp: DomainEvent.Timestamp.from(now()),
          causationId: command.metadata.id,
          correlationId: command.metadata.correlationId ?? command.metadata.id,
          ...(command.metadata.idempotencyKey === undefined ? {} : { idempotencyKey: command.metadata.idempotencyKey }),
          actor,
        },
      }));
      if (authorizationVersion() !== decision.on) {
        if (attempts === maxAttempts) return { ok: false, error: { kind: "contended", attempts } };
        attempts += 1;
        decision = await decide();
        if (!decision.ok) return decision;
        continue;
      }
      const appended = await p.store.append(streamOf(target), streamRevision, events);
      if (appended.ok) {
        return { ok: true, events: events.map((event, index) => ({ ...event, stream: streamOf(target), revision: streamRevision + index + 1 })) };
      }
    }
  };

  return {
    dispatch,
    load: loaded,
  };
};
