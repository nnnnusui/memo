import { DomainCommand } from "@/shared/core/es/DomainCommand";
import { uuidv7 } from "@/shared/fn/uuidv7";

/** A command of any aggregate, as the bus and the replicas carry it. */
export type AnyCommand = DomainCommand<string, unknown>;

/** The aggregate a command is sent to: its kind, such as `"textChunk"`, and its ID. */
export type Target = { kind: string; id: string };

/** The name of the event stream of `target`. */
export const streamOf = (target: Target): string => `${target.kind}:${target.id}`;

/**
 * Creates a command. The client calls this when the user acts, so the command ID, and the IDs inside the payload,
 * are fixed before the command is sent; re-running a pending command then gives the same result.
 * @example
 *   Command.create("writeText", { piece: { id: PieceId.generate(), text: "Hello" }, after: null });
 */
const create = (
  kind: string,
  payload: unknown,
  options: { id?: string; correlationId?: string; expectedRevision?: number; now?: number } = {},
): AnyCommand => ({
  kind,
  payload,
  metadata: {
    id: DomainCommand.Id.from(options.id ?? uuidv7()),
    timestamp: DomainCommand.Timestamp.from(options.now ?? Date.now()),
    ...(options.correlationId === undefined ? {} : { correlationId: options.correlationId }),
    ...(options.expectedRevision === undefined ? {} : { expectedRevision: options.expectedRevision }),
  },
});

/**
 * The ID of a command that `causeId` leads to, at the named step. The same cause and step always give the same ID,
 * so a retried command is recognized as the same one.
 */
const derivedId = (causeId: string, step: string): string => `${causeId}/${step}`;

export const Command = { create, derivedId };
