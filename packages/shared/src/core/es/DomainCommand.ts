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

export type Authority = "granted" | "domainDefault";

export type DomainCommandMetadata = {
  expectedRevision?: number;
  id: typeof DomainCommandId.type;
  timestamp: typeof DomainCommandTimestamp.type;
  causationId?: string;
  correlationId?: string;
  idempotencyKey?: string;
  /** The `correlationId` of the commands that this one takes back. What the sender says, and not checked. */
  reverts?: string;
  /** Set by the server; a client's own value is replaced. */
  actor?: Actor;
  /** Set by the server, as `actor` is. */
  authority?: "domainDefault";
};
