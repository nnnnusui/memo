import { DomainEvent } from "@/shared/core/es/DomainEvent";
import type { AnyAggregate } from "@/shared/core/es/runtime/Aggregate";
import type { AnyCommand } from "@/shared/core/es/runtime/Command";
import type { AnyEvent, StoredEvent } from "@/shared/core/es/runtime/Event";

/**
 * A client's copy of one aggregate: the state confirmed by server events, and the commands sent but not yet
 * accepted. Text being typed and not yet committed (a draft) is not here; it becomes a pending command on commit.
 */
export type Replica = {
  confirmed: unknown;
  version: number;
  pending: readonly AnyCommand[];
};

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
  empty: { confirmed: undefined, version: 0, pending: [] } as Replica,

  /** Queues `command`; the caller sends it to the server. */
  submit: (replica: Replica, command: AnyCommand): Replica => ({ ...replica, pending: [...replica.pending, command] }),

  /**
   * The state to display: the confirmed state with the pending commands handled and applied on top. Because `handle`
   * and `apply` are pure, this is recomputed from scratch whenever either part changes.
   */
  view: (aggregate: AnyAggregate, replica: Replica): unknown =>
    replica.pending.reduce((state, command) => predict(aggregate, state, command), replica.confirmed),

  /**
   * Applies server events in version order, skipping those already applied, and drops the pending commands they
   * confirm. Events must arrive without gaps; a client that missed some reads the stream from `version`.
   */
  receive: (aggregate: AnyAggregate, replica: Replica, events: readonly StoredEvent[]): Replica => {
    let { confirmed, version } = replica;
    const confirmedCommands = new Set<string>();
    for (const event of [...events].sort((a, b) => a.version - b.version)) {
      if (event.version <= version) continue;
      if (event.version !== version + 1) throw new Error(`Missing events before version ${event.version}`);
      confirmed = aggregate.apply(confirmed, event);
      version = event.version;
      if (event.metadata.causationId !== undefined) confirmedCommands.add(event.metadata.causationId);
    }
    const pending = replica.pending.filter((command) => !confirmedCommands.has(command.metadata.id));
    return { confirmed, version, pending };
  },

  /** Drops a pending command that the server rejected. */
  reject: (replica: Replica, commandId: string): Replica => ({
    ...replica,
    pending: replica.pending.filter((command) => command.metadata.id !== commandId),
  }),
};
