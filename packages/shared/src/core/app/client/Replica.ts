import { DomainEvent } from "@/shared/core/es/DomainEvent";
import type { AnyAggregate } from "@/shared/core/es/runtime/Aggregate";
import type { AnyCommand } from "@/shared/core/es/runtime/Command";
import type { AnyEvent, StoredEvent } from "@/shared/core/es/runtime/Event";

/**
 * A client's copy of one aggregate: the state confirmed by server events, the commands sent but not yet accepted, and
 * the commands the server rejected, kept to be shown until they are sent again or discarded. Text being typed and not
 * yet committed (a draft) is not here; it becomes a pending command on commit.
 */
export type Replica = {
  confirmed: unknown;
  revision: number;
  pending: readonly AnyCommand[];
  rejected: readonly AnyCommand[];
};

/** What brought a layer: a pending or a rejected command, by its ID. The confirmed layer has none. */
export type LayerSource = { layer: "pending" | "rejected"; command: string };

/** The state after one layer of a replica, and what brought it. */
export type Layer = { state: unknown; source: LayerSource | undefined };

/** Handles and applies `command` on `state`, as the server would; a command the server would reject changes nothing. */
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

  /** Queues `command`; the caller sends it to the server. */
  submit: (replica: Replica, command: AnyCommand): Replica => ({ ...replica, pending: [...replica.pending, command] }),

  /**
   * The state to display: the confirmed state with the pending commands handled and applied on top. Because `handle`
   * and `apply` are pure, this is recomputed from scratch whenever either part changes.
   */
  view: (aggregate: AnyAggregate, replica: Replica): unknown =>
    replica.pending.reduce((state, command) => predict(aggregate, state, command), replica.confirmed),

  /**
   * The layers of the replica, from the bottom: the confirmed state, then the state after each pending command, then
   * after each rejected one, predicted as `view` does. A rejected command that no longer applies changes nothing. The
   * last layer is what the client would show if every command it sent were accepted; no command is predicted on it.
   * @example
   *   const layers = Replica.layers(aggregate, replica);
   *   layers.at(-1)!.state; // the state with the rejected commands too
   */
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

  /**
   * Applies server events in revision order, skipping those already applied, and drops the pending commands they
   * confirm. Events must arrive without gaps; a client that missed some reads the stream from `revision`.
   */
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

  /**
   * Takes the state the server has after event `revision`, in place of the events up to there, and drops the pending
   * commands that `commands` names, whose events it holds. An older state than the confirmed one is passed over.
   */
  adopt: (replica: Replica, server: { state: unknown; revision: number; commands: readonly string[] }): Replica => {
    const held = new Set(server.commands);
    const pending = replica.pending.filter((command) => !held.has(command.metadata.id));
    return server.revision < replica.revision
      ? replica
      : { ...replica, confirmed: server.state, revision: server.revision, pending };
  },

  /** Drops a pending command whose events the confirmed state holds, or that led to none. */
  confirm: (replica: Replica, commandId: string): Replica => ({
    ...replica,
    pending: replica.pending.filter((command) => command.metadata.id !== commandId),
  }),

  /** Moves a pending command that the server rejected to the rejected commands, after those rejected before it. */
  reject: (replica: Replica, commandId: string): Replica => {
    const command = replica.pending.find((it) => it.metadata.id === commandId);
    return {
      ...replica,
      pending: replica.pending.filter((it) => it !== command),
      rejected: command ? [...replica.rejected, command] : replica.rejected,
    };
  },

  /** Drops a rejected command, which is sent again as a new command or discarded. */
  discard: (replica: Replica, commandId: string): Replica => ({
    ...replica,
    rejected: replica.rejected.filter((command) => command.metadata.id !== commandId),
  }),
};
