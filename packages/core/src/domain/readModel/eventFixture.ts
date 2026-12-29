import { Actor } from "@/shared/core/es/Actor";
import { DomainEvent } from "@/shared/core/es/DomainEvent";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

const revisions = new Map<string, number>();

/** Numbered after the ones made before it for the same stream. */
export const event = (stream: string, kind: string, payload: unknown, actor: Actor = Actor.user("alice"), at = 0): StoredEvent => {
  const revision = (revisions.get(stream) ?? 0) + 1;
  revisions.set(stream, revision);
  return {
    stream,
    revision,
    kind,
    payload,
    metadata: { id: DomainEvent.Id.from(crypto.randomUUID()), timestamp: DomainEvent.Timestamp.from(at), actor },
  };
};

export const resetRevisions = () => revisions.clear();

const uuids = new Map<string, string>();
const names = new Map<string, string>();

/**
 * The same one each time, for specs whose IDs have to be UUIDs. `nameOf` reads the name back.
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

/** Whatever the version digit of `id`. `id` itself when it stands for no name. */
export const nameOf = (id: string): string => names.get(`${id.slice(0, 14)}7${id.slice(15)}`) ?? id;
