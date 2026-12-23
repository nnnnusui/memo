import { Actor } from "@/shared/core/es/Actor";
import { DomainEvent } from "@/shared/core/es/DomainEvent";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

/** Stored events for the specs of read models, numbered per stream. */

const revisions = new Map<string, number>();

/** A stored event of `stream`, numbered after the ones made before it for the same stream. */
export const event = (stream: string, kind: string, payload: unknown, actor: Actor = Actor.user("alice")): StoredEvent => {
  const revision = (revisions.get(stream) ?? 0) + 1;
  revisions.set(stream, revision);
  return {
    stream,
    revision,
    kind,
    payload,
    metadata: { id: DomainEvent.Id.from(crypto.randomUUID()), timestamp: DomainEvent.Timestamp.from(0), actor },
  };
};

/** Starts the numbering of every stream again. */
export const resetRevisions = () => revisions.clear();

const uuids = new Map<string, string>();
const names = new Map<string, string>();

/**
 * A UUID v7 that stands for `name`, the same one each time, for specs whose IDs must be UUIDs, such as a referent whose
 * details `Details` finds; `nameOf` reads the name back, so what a spec shows stays readable.
 * @example
 *   uuidOf("memo"); // "00000000-0000-7000-8000-000000000001", the first name asked for
 */
export const uuidOf = (name: string): string => {
  const known = uuids.get(name);
  if (known) return known;
  const id = `00000000-0000-7000-8000-${(uuids.size + 1).toString(16).padStart(12, "0")}`;
  uuids.set(name, id);
  names.set(id, name);
  return id;
};

/** The name `uuidOf` gave `id`, whatever its version digit, or `id` itself when it gave none. */
export const nameOf = (id: string): string => names.get(`${id.slice(0, 14)}7${id.slice(15)}`) ?? id;
