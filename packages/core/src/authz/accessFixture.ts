import { Actor } from "@/shared/core/es/Actor";
import type { AccessLoader } from "@/shared/core/authz/Scopes";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import { Details, ReferentId } from "@/core/domain/id";
import { event as storedEvent, resetRevisions, uuidOf } from "@/core/domain/readModel/eventFixture";

import { Access, type AccessAttributes, type AccessState } from "./Access";
import { accessChangesOf } from "./AccessChanges";
import type { Role } from "./Role";

/** Events and a sample scope tree for the specs of access control. */

/** The referents of the specs that have details, or whose details a spec creates: their IDs must be UUIDs. */
const described = ["m", "c", "t", "o", "g", "sec", "tsec", "mn", "tn", "cn", "gn", "zz"] as const;

/** The documents of the specs, by the referent whose details each holds. */
const documents: Readonly<Record<string, (typeof described)[number]>> = {
  d: "m", cd: "c", td: "t", e: "o", gd: "g", sd: "sec", tsd: "tsec", mnd: "mn", tnd: "tn", cnd: "cn", gnd: "gn", zzd: "zz",
};

const ids = new Map<string, string>([
  ...described.map((name): [string, string] => [name, uuidOf(name)]),
  ...Object.entries(documents).map(([name, owner]): [string, string] => [name, Details.of(ReferentId.from(uuidOf(owner)))]),
]);

/**
 * The ID a spec names `name` by: a UUID for a referent with details and for the document of its details, which
 * `Details` derives from the referent's, and `name` itself for anything else, so the specs read by names.
 */
export const id = (name: string): string => ids.get(name) ?? name;

/** `value` with every name `id` knows replaced by its ID, in strings, arrays and objects, and in `kind:name` streams. */
export const resolve = <T>(value: T): T => {
  if (typeof value === "string") {
    const at = value.indexOf(":");
    return (at > 0 && !ids.has(value) ? `${value.slice(0, at + 1)}${id(value.slice(at + 1))}` : id(value)) as T;
  }
  if (Array.isArray(value)) return value.map(resolve) as T;
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, resolve(item)])) as T;
  }
  return value;
};

/** A stored event of the specs, its stream and payload written by names. */
export const event = (stream: string, kind: string, payload: unknown, actor?: Actor): StoredEvent =>
  storedEvent(resolve(stream), kind, resolve(payload), actor);

/** The event an access change appends, as the access aggregate accepts it. */
const eventKinds = { attach: "attached", reparent: "reparented", open: "opened" } as const;

/**
 * The accesses that `events` leave: the access events among them, and the changes each domain event leads to, as the
 * effects of the command bus would append them.
 */
export const accessesOf = (events: readonly StoredEvent[]): Map<string, AccessState> => {
  const accesses = new Map<string, AccessState>();
  const apply = (id: string, kind: string, payload: unknown) => {
    const next = Access.apply(accesses.get(id) as never, { kind, payload, metadata: events[0]!.metadata } as never);
    accesses.set(id, next as AccessState);
  };
  for (const event of events) {
    if (event.stream.startsWith("access:")) apply(event.stream.slice("access:".length), event.kind, event.payload);
    for (const change of accessChangesOf(event)) apply(change.scope, eventKinds[change.kind], change.payload);
  }
  return accesses;
};

/** Loads the accesses of `events`. */
export const loaderOf = (events: readonly StoredEvent[]): AccessLoader<Role, AccessAttributes> => {
  const accesses = accessesOf(events);
  return async (id) => accesses.get(id);
};

/**
 * A workspace `w` that alice created and owns, where bob is a commenter, with a memo `m` whose text is the document
 * `d` and its text chunk `s`. Bob comments on `d`: the comment `c`, its details `cd` with the text chunk `cs`, and the
 * link `l` from the text of `s` to `c`.
 */
export const sampleEvents = (): StoredEvent[] => {
  resetRevisions();
  const bob = Actor.user("bob");
  return [
    event("workspace:w", "created", { id: "w", name: "W" }),
    event("access:w", "granted", { user: "bob", role: "commenter" }),
    event("referent:m", "created", { id: "m", kind: "memo", label: "D", parent: { kind: "workspace", id: "w" } }),
    event("document:d", "created", { id: "d" }),
    event("textChunk:s", "created", { id: "s", document: "d" }),
    event("textChunk:s", "textWritten", { piece: { id: "p", text: "ES" }, after: null }),
    event("referent:c", "created", { id: "c", kind: "comment", label: "ES", parent: { kind: "document", id: "d" } }, bob),
    event("document:cd", "created", { id: "cd" }, bob),
    event("textChunk:cs", "created", { id: "cs", document: "cd" }, bob),
    event("link:l", "created", {
      id: "l",
      kind: "refersTo",
      source: { kind: "text", chunk: "s", start: { piece: "p", offset: 0 }, end: { piece: "p", offset: 1 } },
      target: { kind: "referent", id: "c" },
    }, bob),
  ];
};
