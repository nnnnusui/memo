import { Actor } from "@/shared/core/es/Actor";
import { DomainEvent } from "@/shared/core/es/DomainEvent";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

/** Stored events for the specs of read models, numbered per stream. */

const versions = new Map<string, number>();

/** A stored event of `stream`, numbered after the ones made before it for the same stream. */
export const event = (stream: string, kind: string, payload: unknown, actor: Actor = Actor.user("alice")): StoredEvent => {
  const version = (versions.get(stream) ?? 0) + 1;
  versions.set(stream, version);
  return {
    stream,
    version,
    kind,
    payload,
    metadata: { id: DomainEvent.Id.from(crypto.randomUUID()), timestamp: DomainEvent.Timestamp.from(0), actor },
  };
};

/** Starts the numbering of every stream again. */
export const resetVersions = () => versions.clear();
