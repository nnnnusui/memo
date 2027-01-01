import { Actor } from "@/shared/core/es/Actor";
import { DomainEvent } from "@/shared/core/es/DomainEvent";
import type { Authority } from "@/shared/core/es/DomainCommand";
import { Loaded, type AnyAggregate } from "@/shared/core/es/runtime/Aggregate";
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

export type AuthorizeRequest = { actor: Actor; target: Target; command: AnyCommand };

export type Authorization = { ok: true; authority?: Authority } | { ok: false; reason: unknown };

export type Effect = { target: Target; command: AnyCommand };

export type DispatchResult = { ok: true; events: StoredEvent[] } | { ok: false; error: BusError };

export type Loader = (target: Target) => Promise<Loaded>;

export const createLoader = (p: {
  store: Pick<EventStore, "read">;
  aggregates: Readonly<Record<string, AnyAggregate>>;
}): Loader => async (target) => Loaded.fold(p.aggregates[target.kind], Loaded.empty, await p.store.read(streamOf(target)));

export type CommandBus = {
  /** `actor` is trusted, not authenticated. */
  dispatch: (target: Target, command: AnyCommand, actor: Actor) => Promise<DispatchResult>;
  load: Loader;
};

/**
 * - Nothing reads a command before `validate` passes it, not even `authorize`, as that reads the payload.
 * - `authorize` comes before the idempotency key is looked up, so that a retry reveals nothing to an actor who may not
 *   send the command.
 * - An idempotency key matches only the commands of the same actor, so that a key another actor used first neither
 *   blocks nor answers one.
 * - The answer waits for the effects, and for the effects of their own events, so that the sender's next command finds
 *   them. One that fails is not retried.
 * - A `load` that is behind the store makes the append conflict, and is asked again.
 */
export const createCommandBus = (p: {
  store: EventStore;
  aggregates: Readonly<Record<string, AnyAggregate>>;
  load?: Loader;
  authorize?: (request: AuthorizeRequest) => Promise<Authorization>;
  effects?: (event: StoredEvent) => Promise<readonly Effect[]> | readonly Effect[];
  now?: () => number;
}): CommandBus => {
  const now = p.now ?? Date.now;
  const load = p.load ?? createLoader(p);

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
      const { state, facts } = await load(target);
      const streamRevision = facts.revision;
      const key = command.metadata.idempotencyKey;
      const done = key === undefined
        ? []
        : (await p.store.findByKey(streamOf(target), key)).filter((event) => Actor.is(event.metadata.actor, actor));
      if (done.length > 0) return { ok: true, events: done };

      if (aggregate.check) {
        const checked = await aggregate.check({ target, command, facts, load });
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
      if (result.events.length === 0) return { ok: true, events: [] };

      const events: AnyEvent[] = result.events.map((input) => ({
        ...input,
        metadata: {
          id: DomainEvent.Id.from(uuidv7()),
          timestamp: DomainEvent.Timestamp.from(now()),
          causationId: command.metadata.id,
          correlationId: command.metadata.correlationId ?? command.metadata.id,
          ...(command.metadata.idempotencyKey === undefined ? {} : { idempotencyKey: command.metadata.idempotencyKey }),
          ...(command.metadata.reverts === undefined ? {} : { reverts: command.metadata.reverts }),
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
    load,
  };
};
