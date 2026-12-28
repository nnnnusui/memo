import { DomainEvent } from "@/shared/core/es/DomainEvent";
import type { AnyAggregate } from "@/shared/core/es/runtime/Aggregate";
import type { AnyCommand } from "@/shared/core/es/runtime/Command";
import type { AnyEvent, StoredEvent } from "@/shared/core/es/runtime/Event";

export type Replica = {
  confirmed: unknown;
  revision: number;
  pending: readonly AnyCommand[];
  rejected: readonly AnyCommand[];
};

export type LayerSource = { layer: "pending" | "rejected"; command: string };

/** `source` is `undefined` for the confirmed layer. */
export type Layer = { state: unknown; source: LayerSource | undefined };

/** A command the server would reject changes nothing. */
const predict = (aggregate: AnyAggregate, state: unknown, command: AnyCommand): unknown => {
  let result: ReturnType<AnyAggregate["handle"]>;
  try {
    result = aggregate.handle(state, command);
  } catch {
    return state;
  }
  if (!result.ok) return state;
  return result.events.reduce<unknown>((s, input, index) => {
    const event: AnyEvent = {
      ...input,
      metadata: {
        id: DomainEvent.Id.from(`${command.metadata.id}/predicted/${index}`),
        timestamp: DomainEvent.Timestamp.from(command.metadata.timestamp),
        causationId: command.metadata.id,
      },
    };
    return aggregate.apply(s, event);
  }, state);
};

export const Replica = {
  empty: { confirmed: undefined, revision: 0, pending: [], rejected: [] } as Replica,

  submit: (replica: Replica, command: AnyCommand): Replica => ({ ...replica, pending: [...replica.pending, command] }),

  view: (aggregate: AnyAggregate, replica: Replica): unknown =>
    replica.pending.reduce((state, command) => predict(aggregate, state, command), replica.confirmed),

  layers: (aggregate: AnyAggregate, replica: Replica): Layer[] => {
    const layers: Layer[] = [{ state: replica.confirmed, source: undefined }];
    const add = (layer: LayerSource["layer"]) => (command: AnyCommand) => {
      const state = predict(aggregate, layers.at(-1)!.state, command);
      layers.push({ state, source: { layer, command: command.metadata.id } });
    };
    replica.pending.forEach(add("pending"));
    replica.rejected.forEach(add("rejected"));
    return layers;
  },

  receive: (aggregate: AnyAggregate, replica: Replica, events: readonly StoredEvent[]): Replica => {
    let { confirmed, revision } = replica;
    const confirmedCommands = new Set<string>();
    for (const event of [...events].sort((a, b) => a.revision - b.revision)) {
      if (event.revision <= revision) continue;
      if (event.revision !== revision + 1) throw new Error(`Missing events before revision ${event.revision}`);
      confirmed = aggregate.apply(confirmed, event);
      revision = event.revision;
      if (event.metadata.causationId !== undefined) confirmedCommands.add(event.metadata.causationId);
    }
    const pending = replica.pending.filter((command) => !confirmedCommands.has(command.metadata.id));
    return { ...replica, confirmed, revision, pending };
  },

  /** `commands` are those whose events `state` holds. */
  adopt: (replica: Replica, server: { state: unknown; revision: number; commands: readonly string[] }): Replica => {
    const held = new Set(server.commands);
    const pending = replica.pending.filter((command) => !held.has(command.metadata.id));
    return server.revision < replica.revision
      ? replica
      : { ...replica, confirmed: server.state, revision: server.revision, pending };
  },

  /** For a command whose events the confirmed state holds, or that led to none. */
  confirm: (replica: Replica, commandId: string): Replica => ({
    ...replica,
    pending: replica.pending.filter((command) => command.metadata.id !== commandId),
  }),

  reject: (replica: Replica, commandId: string): Replica => {
    const command = replica.pending.find((it) => it.metadata.id === commandId);
    return {
      ...replica,
      pending: replica.pending.filter((it) => it !== command),
      rejected: command ? [...replica.rejected, command] : replica.rejected,
    };
  },

  discard: (replica: Replica, commandId: string): Replica => ({
    ...replica,
    rejected: replica.rejected.filter((command) => command.metadata.id !== commandId),
  }),
};
