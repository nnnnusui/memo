import type { DiscoveryQuery } from "@/core/domain/readModel/DiscoveryIndex";
import { subjectOf } from "@/core/domain/readModel/DiscoveryIndex";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

/**
 * What a client subscribes to and reads over the network, named `<kind>:<id>`: a stream, by its own name, or the answer
 * of a discovery query, by the kind of the query and the ID it asks about.
 */
export type Topic = string;

/** */
export const topicOf = (query: DiscoveryQuery): Topic => `${query.kind}:${subjectOf(query)}`;

/** The kinds of the topics that are answers. */
export const answerKinds = ["linksOfChunk", "linksFrom", "linksTo", "linksLabeled", "referentsOf", "workspacesOf"] as const satisfies readonly DiscoveryQuery["kind"][];

/** */
export const isAnswerKind = (kind: string): boolean => (answerKinds as readonly string[]).includes(kind);

/**
 * What a topic is now:
 *
 * - `state`: a stream after its event `revision`, 0 when it has none yet, with the text of the pieces it places and
 *   the IDs of the latest commands it holds the events of.
 * - `answer`: the IDs that answer a query, whether the reader may read each or not. `version` grows with each change.
 * - `unreadable`: the reader may not read it, or nothing is known of its ID.
 */
export type TopicRead
  = | { kind: "state"; state?: unknown; revision: number; commands: string[]; pieces: Record<string, string> }
    | { kind: "answer"; ids: string[]; version: number }
    | { kind: "unreadable" };

/**
 * What a connection is pushed about a topic it subscribes to. A push may be lost: a client finds that by a gap in the
 * revisions of `events` and reads the topic again.
 *
 * - `events`: the next events of a stream, with the text of the pieces they place from another.
 * - `answer`: a changed answer, whole.
 * - `forget`: the reader may no longer read the topic.
 * - `resume`: the reader may read the topic from now on, so it is to be read again.
 */
export type Push
  = | { kind: "events"; topic: Topic; events: StoredEvent[]; pieces: Record<string, string> }
    | { kind: "answer"; topic: Topic; ids: string[]; version: number }
    | { kind: "forget"; topic: Topic }
    | { kind: "resume"; topic: Topic };
