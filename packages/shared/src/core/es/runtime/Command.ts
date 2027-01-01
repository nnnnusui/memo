import { DomainCommand } from "@/shared/core/es/DomainCommand";
import { uuidv7 } from "@/shared/fn/uuidv7";

export type AnyCommand = DomainCommand<string, unknown>;

export type Target = { kind: string; id: string };

export const streamOf = (target: Target): string => `${target.kind}:${target.id}`;

export const targetOf = (stream: string): Target => {
  const at = stream.indexOf(":");
  return { kind: stream.slice(0, at), id: stream.slice(at + 1) };
};

/** The ID is fixed before the command is sent, so that re-running a pending one gives the same result. */
const create = (
  kind: string,
  payload: unknown,
  options: { correlationId?: string; idempotencyKey?: string; expectedRevision?: number; reverts?: string; now?: number } = {},
): AnyCommand => ({
  kind,
  payload,
  metadata: {
    id: DomainCommand.Id.from(uuidv7()),
    timestamp: DomainCommand.Timestamp.from(options.now ?? Date.now()),
    ...(options.correlationId === undefined ? {} : { correlationId: options.correlationId }),
    ...(options.idempotencyKey === undefined ? {} : { idempotencyKey: options.idempotencyKey }),
    ...(options.reverts === undefined ? {} : { reverts: options.reverts }),
    ...(options.expectedRevision === undefined ? {} : { expectedRevision: options.expectedRevision }),
  },
});

export const Command = { create };
