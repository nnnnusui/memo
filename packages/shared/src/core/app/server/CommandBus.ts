import type { Actor } from "@/shared/core/es/Actor";
import { DomainEvent } from "@/shared/core/es/DomainEvent";
import type { AnyAggregate } from "@/shared/core/es/runtime/Aggregate";
import { streamOf, type AnyCommand, type Target } from "@/shared/core/es/runtime/Command";
import type { AnyEvent, StoredEvent } from "@/shared/core/es/runtime/Event";
import { uuidv7 } from "@/shared/fn/uuidv7";

import type { EventStore } from "../../infra/EventStore";

export type BusError
  = | { kind: "unknownAggregate"; aggregate: string }
    | { kind: "unsupportedCommand"; command: string; message: string }
    | { kind: "revisionMismatch"; expected: number; actual: number }
    | { kind: "rejected"; error: unknown }
    | { kind: "forbidden"; reason: unknown };

/** What `authorize` is asked: whether `actor` may send `command` to `target`. */
export type AuthorizeRequest = { actor: Actor; target: Target; command: AnyCommand };

/** The answer of `authorize`: allowed, or forbidden with a reason to show. */
export type Authorization = { ok: true } | { ok: false; reason: unknown };

export type DispatchResult = { ok: true; events: StoredEvent[] } | { ok: false; error: BusError };

export type CommandBus = {
  /** Handles `command` on `target` as sent by `actor`, which the caller takes from the connection. */
  dispatch: (target: Target, command: AnyCommand, actor: Actor) => Promise<DispatchResult>;
  /** The current state and version of `target`, built from its events. */
  load: (target: Target) => Promise<{ state: unknown; version: number }>;
};

/**
 * Accepts commands for the server: loads the aggregate, handles the command, and appends the resulting events.
 *
 * - `authorize`, when given, is asked first, before anything else is read: a command it forbids is answered with
 *   `forbidden`, even when it was accepted before, so retrying reveals nothing to an actor who may not send it.
 * - A command whose events are already stored, found by the events' `causationId`, is answered with those events, so
 *   a retried command takes effect once.
 * - A command with `expectedRevision` is rejected unless the aggregate is at that version. Text commands leave it
 *   out, since they refer to characters by ID and stay valid when other commands are accepted first.
 * - When another writer appends first, the command is handled again on the new state.
 * - `actor` replaces whatever actor the command's metadata names, and is written into the metadata of its events.
 */
export const createCommandBus = (p: {
  store: EventStore;
  aggregates: Readonly<Record<string, AnyAggregate>>;
  authorize?: (request: AuthorizeRequest) => Promise<Authorization>;
  now?: () => number;
}): CommandBus => {
  const now = p.now ?? Date.now;

  const load = async (target: Target) => {
    const aggregate = p.aggregates[target.kind];
    const events = await p.store.read(streamOf(target));
    const state = aggregate ? events.reduce<unknown>((s, e) => aggregate.apply(s, e), undefined) : undefined;
    return { state, version: events.length, events };
  };

  const dispatch = async (target: Target, sent: AnyCommand, actor: Actor): Promise<DispatchResult> => {
    const command: AnyCommand = { ...sent, metadata: { ...sent.metadata, actor } };
    const aggregate = p.aggregates[target.kind];
    if (!aggregate) return { ok: false, error: { kind: "unknownAggregate", aggregate: target.kind } };
    if (p.authorize) {
      const authorization = await p.authorize({ actor, target, command });
      if (!authorization.ok) return { ok: false, error: { kind: "forbidden", reason: authorization.reason } };
    }

    for (;;) {
      const { state, version, events: past } = await load(target);
      const done = past.filter((event) => event.metadata.causationId === command.metadata.id);
      if (done.length > 0) return { ok: true, events: done };

      const expected = command.metadata.expectedRevision;
      if (expected !== undefined && expected !== version) {
        return { ok: false, error: { kind: "revisionMismatch", expected, actual: version } };
      }

      let result: ReturnType<AnyAggregate["handle"]>;
      try {
        result = aggregate.handle(state, command);
      } catch (error) {
        // The domain throws when no handler exists for the command in the current state, such as editing a section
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
          actor,
        },
      }));
      const appended = await p.store.append(streamOf(target), version, events);
      if (appended.ok) {
        return { ok: true, events: events.map((event, index) => ({ ...event, stream: streamOf(target), version: version + index + 1 })) };
      }
    }
  };

  return {
    dispatch,
    load: async (target) => {
      const { state, version } = await load(target);
      return { state, version };
    },
  };
};
