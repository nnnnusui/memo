import { Actor } from "@/shared/core/es/Actor";
import type { AnyAggregate } from "@/shared/core/es/runtime/Aggregate";
import { Command } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import { Details, ReferentId, WorkspaceId } from "@/core/domain/id";
import { event as storedEvent, resetRevisions, uuidOf } from "@/core/domain/readModel/eventFixture";

import { Access, WorkspaceAccess, type AccessState } from "./Access";
import { Assignment, type AssignmentState } from "./Assignment";
import { assignmentChangesOf, type AssignmentReader } from "./AssignmentChanges";
import type { PolicyContext } from "./Policy";

/** Events and a sample workspace for the specs of access control. */

/** The referents of the specs that have details, or whose details a spec creates: their IDs must be UUIDs. */
const described = ["m", "c", "t", "o", "g", "sec", "tsec", "mn", "tn", "cn", "gn", "zz", "pm"] as const;

/** The documents of the specs, by the referent whose details each holds. */
const documents: Readonly<Record<string, (typeof described)[number]>> = {
  d: "m", cd: "c", td: "t", e: "o", gd: "g", sd: "sec", tsd: "tsec", mnd: "mn", tnd: "tn", cnd: "cn", gnd: "gn", zzd: "zz", pd: "pm",
};

/** The workspaces of the specs, whose accesses are named after them: `wa` is that of `w`. */
const workspaces = ["w", "v", "z"] as const;

const ids = new Map<string, string>([
  ...workspaces.flatMap((name): [string, string][] =>
    [[name, uuidOf(name)], [`${name}a`, WorkspaceAccess.of(WorkspaceId.from(uuidOf(name)))]]),
  ...described.map((name): [string, string] => [name, uuidOf(name)]),
  ...Object.entries(documents).map(([name, owner]): [string, string] => [name, Details.of(ReferentId.from(uuidOf(owner)))]),
]);

/**
 * The ID a spec names `name` by: a UUID for a workspace, a referent with details, and the access and the document
 * whose IDs are derived from theirs, and `name` itself for anything else, so the specs read by names.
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

/** The states that `events` leave: the accesses and the assignments, by ID. */
export type Accesses = { access: Map<string, AccessState>; assignment: Map<string, AssignmentState> };

const entities = { access: Access, assignment: Assignment } as unknown as Record<keyof Accesses, AnyAggregate>;

/**
 * The accesses and assignments that `events` leave: the events of either among them, and the changes each event leads
 * to, handled as the effects of the command bus would be.
 */
export const accessesOf = async (events: readonly StoredEvent[]): Promise<Accesses> => {
  const states: Accesses = { access: new Map(), assignment: new Map() };
  const take = async (stored: StoredEvent): Promise<void> => {
    const [kind, target] = [stored.stream.slice(0, stored.stream.indexOf(":")), stored.stream.slice(stored.stream.indexOf(":") + 1)];
    if (kind === "access" || kind === "assignment") {
      const map = states[kind] as Map<string, unknown>;
      map.set(target, entities[kind].apply(map.get(target), stored));
    }
    for (const change of await assignmentChangesOf(stored, readerOf(states))) {
      const result = entities[change.target.kind].handle(states[change.target.kind].get(change.target.id), Command.create(change.kind, change.payload));
      if (!result.ok) throw new Error(`${change.kind} on ${change.target.id}: ${JSON.stringify(result.error)}`);
      for (const input of result.events) {
        await take(storedEvent(`${change.target.kind}:${change.target.id}`, input.kind, input.payload, Actor.system));
      }
    }
  };
  for (const stored of events) await take(stored);
  return states;
};

/** Reads `states` as the changes an event leads to do. */
export const readerOf = (states: Accesses): AssignmentReader => ({
  assignment: async (target) => states.assignment.get(target),
  followersOf: (target, access) =>
    [...states.assignment].filter(([, state]) => state.follows === target && state.access === access).map(([follower]) => follower),
});

/** Loads the assignments and accesses of `events`. */
export const loaderOf = async (events: readonly StoredEvent[]): Promise<PolicyContext["load"]> => {
  const states = await accessesOf(events);
  return { assignment: async (target) => states.assignment.get(target), access: async (target) => states.access.get(target) };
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
    event("access:wa", "granted", { user: "bob", role: "commenter" }),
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
