import { Actor } from "@/shared/core/es/Actor";
import { DomainEvent } from "@/shared/core/es/DomainEvent";
import { Facts } from "@/shared/core/es/Facts";
import type { Authority } from "@/shared/core/es/DomainCommand";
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
    | { kind: "forbidden"; reason: unknown };

/** What `authorize` is asked: whether `actor` may send `command` to `target`. */
export type AuthorizeRequest = { actor: Actor; target: Target; command: AnyCommand };

/**
 * The answer of `authorize`: allowed, by a role or, as `domainDefault`, as far as the rule of the aggregate allows, or
 * forbidden with a reason to show.
 */
export type Authorization = { ok: true; authority?: Authority } | { ok: false; reason: unknown };

/** A command the application sends as the system actor because an event was stored, such as the assignment of a new ID. */
export type Effect = { target: Target; command: AnyCommand };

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
 * - The authority it allows the command by is written into the command's metadata, as the actor is, when it is
 *   `domainDefault`, and dropped otherwise, whatever the sender wrote; the aggregate's `check` decides such a command
 *   by its own rule. What `authorize` reads may change before the events are appended, which the bus allows.
 * - A command with an `idempotencyKey` that the target's stream already holds, in the events of a command from the
 *   same actor, is answered with those events, so a command sent again takes effect once. Only the same actor
 *   matches, the system included, so a key another actor used first neither blocks nor answers the command.
 * - The aggregate's `check`, when it has one, is asked next, on every attempt, and a command it fails is answered with
 *   `rejected`, as one that `handle` refuses.
 * - A command with `expectedRevision` is rejected unless the aggregate is at that revision. Text commands leave it
 *   out, since they refer to characters by ID and stay valid when other commands are accepted first.
 * - When another writer appends first, the command is handled again on the new state.
 * - `actor` replaces whatever actor the command's metadata names, and is written into the metadata of its events.
 * - `effects`, when given, names the commands each appended event leads to, such as the assignment of an ID it
 *   creates, read from what is stored once the event is. The bus sends them as the system actor, with the effects of
 *   their own events, before it answers, so the sender's next command finds them; one that fails is not retried.
 */
export const createCommandBus = (p: {
  store: EventStore;
  aggregates: Readonly<Record<string, AnyAggregate>>;
  authorize?: (request: AuthorizeRequest) => Promise<Authorization>;
  effects?: (event: StoredEvent) => Promise<readonly Effect[]> | readonly Effect[];
  now?: () => number;
}): CommandBus => {
  const now = p.now ?? Date.now;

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
    const { authority: _claimed, ...metadata } = sent.metadata;
    let command: AnyCommand = { ...sent, metadata: { ...metadata, actor } };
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
    if (p.authorize) {
      const authorization = await p.authorize({ actor, target, command });
      if (!authorization.ok) return { ok: false, error: { kind: "forbidden", reason: authorization.reason } };
      if (authorization.authority === "domainDefault") {
        command = { ...command, metadata: { ...command.metadata, authority: "domainDefault" } };
      }
    }
    for (;;) {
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
      const appended = await p.store.append(streamOf(target), streamRevision, events);
      if (appended.ok) {
        const stored = events.map((event, index) => ({ ...event, stream: streamOf(target), revision: streamRevision + index + 1 }));
        for (const event of stored) {
          for (const effect of await p.effects?.(event) ?? []) await dispatch(effect.target, effect.command, Actor.system);
        }
        return { ok: true, events: stored };
      }
    }
  };

  return {
    dispatch,
    load: loaded,
  };
};
