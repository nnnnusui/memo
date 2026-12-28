import type { DiscoveryQuery } from "@/core/domain/readModel/DiscoveryIndex";
import { subjectOf } from "@/core/domain/readModel/DiscoveryIndex";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

/**
 * `<kind>:<id>`: a stream by its own name, or the answer of a discovery query by the kind of the query and the ID it
 * asks about.
 */
export type Topic = string;

export const topicOf = (query: DiscoveryQuery): Topic => `${query.kind}:${subjectOf(query)}`;

export const answerKinds = ["linksOfChunk", "linksFrom", "linksTo", "linksLabeled", "referentsOf", "workspacesOf"] as const satisfies readonly DiscoveryQuery["kind"][];

export const isAnswerKind = (kind: string): boolean => (answerKinds as readonly string[]).includes(kind);

/**
 * - `state`: `revision` is 0 before the first event. `commands` are the latest whose events it holds.
 * - `answer`: the IDs are not filtered by what the reader may read. `version` grows with each change.
 * - `unreadable`: also when nothing is known of the ID.
 */
export type TopicRead
  = | { kind: "state"; state?: unknown; revision: number; commands: string[]; pieces: Record<string, string> }
    | { kind: "answer"; ids: string[]; version: number }
    | { kind: "unreadable" };

/**
 * A push may be lost: a client finds that by a gap in the revisions of `events`, and reads the topic again.
 *
 * - `answer`: the changed answer, whole.
 * - `resume`: the reader may read the topic from now on, and is to read it again.
 */
export type Push
  = | { kind: "events"; topic: Topic; events: StoredEvent[]; pieces: Record<string, string> }
    | { kind: "answer"; topic: Topic; ids: string[]; version: number }
    | { kind: "forget"; topic: Topic }
    | { kind: "resume"; topic: Topic };
