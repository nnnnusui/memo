import type { Actor } from "@/shared/core/es/Actor";
import { Id } from "@/shared/type/struct/Id";
import { Branded } from "@/shared/type/utility/Branded";

const DomainCommandId = Id.define("DomainCommandId");
const DomainCommandTimestamp = Branded.define("DomainCommandTimestamp", 0);
export const DomainCommand = (() => {
  return {
    Id: DomainCommandId,
    Timestamp: DomainCommandTimestamp,
  };
})();

export type DomainCommand<Kind, Payload> = {
  metadata: DomainCommandMetadata;
} & DomainCommandInput<Kind, Payload>;

export type DomainCommandInput<Kind, Payload> = {
  kind: Kind;
  payload: Payload;
};

/**
 * How a command is allowed: `domainDefault` when access control passes it on to the rule of the aggregate it is sent
 * to, which decides by its own state, such as who created a comment.
 */
export type Authority = "granted" | "domainDefault";

export type DomainCommandMetadata = {
  expectedRevision?: number;
  id: typeof DomainCommandId.type;
  timestamp: typeof DomainCommandTimestamp.type;
  /** The command or event that directly caused this one, if any. */
  causationId?: string;
  /** Shared by every command and event of one flow, such as one cross-chunk move. */
  correlationId?: string;
  /**
   * Asks for the command to take effect once: a command with the key that its target's stream already holds from the
   * same actor is answered with the events it led to. A process derives it from its step, such as `<move>/place`.
   */
  idempotencyKey?: string;
  /** Who sent the command, set by the server; a client's own value is replaced. */
  actor?: Actor;
  /** `domainDefault` when access control passes the command on to its aggregate's rule; set by the server only. */
  authority?: "domainDefault";
};
