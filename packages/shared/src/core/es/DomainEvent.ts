import type { Actor } from "@/shared/core/es/Actor";
import { Id } from "@/shared/type/struct/Id";
import { AnyObject } from "@/shared/type/utility/AnyObject";
import { Branded } from "@/shared/type/utility/Branded";

const DomainEventId = Id.define("DomainEventId");
const DomainEventTimestamp = Branded.define("DomainEventTimestamp", 0);
export const DomainEvent = (() => {
  return {
    Id: DomainEventId,
    Timestamp: DomainEventTimestamp,
  };
})();

export type DomainEvent<Kind, Payload> = {
  metadata: DomainEventMetadata;
} & DomainEventInput<Kind, Payload>;

export type DomainEventInput<Kind, Payload> = {
  kind: Kind;
  payload: Payload;
};

export type AnyDomainEvent = DomainEvent<string, AnyObject>;

export type DomainEventMetadata = {
  id: typeof DomainEventId.type;
  timestamp: typeof DomainEventTimestamp.type;
  /** The command or event that directly caused this one, if any. */
  causationId?: string;
  /** Shared by every command and event of one flow, such as one cross-chunk move. */
  correlationId?: string;
  /** The idempotency key of the command that caused this event, by which the command bus recognizes it sent again. */
  idempotencyKey?: string;
  /** Who sent the command that caused this event. */
  actor?: Actor;
};
