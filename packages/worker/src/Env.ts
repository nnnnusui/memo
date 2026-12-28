import type { Push, Topic, TopicRead } from "@/core/app/common/Topic";
import type { DiscoveryQuery } from "@/core/domain/readModel/DiscoveryIndex";
import type { DispatchResult } from "@/shared/core/app/server/CommandBus";
import type { Actor } from "@/shared/core/es/Actor";
import type { Loaded } from "@/shared/core/es/runtime/Aggregate";
import type { AnyCommand, Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

/**
 * The Durable Objects the Worker is bound to: `REALTIME` one for every connection, `USER` for every user, and the others
 * for every ID.
 */
export type DurableObjects = {
  AGGREGATE: DurableObjectNamespace;
  PROJECTION: DurableObjectNamespace;
  FANOUT: DurableObjectNamespace;
  REALTIME: DurableObjectNamespace;
  USER: DurableObjectNamespace;
};

/** The clients that the owner of the server registered with the providers to sign in with, if any. */
type ProviderClients = {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
};

/** */
export type Env = DurableObjects & ProviderClients;

/** The text of pieces, by their IDs. */
export type PieceTexts = Readonly<Record<string, string>>;

/** Events with the text that they place from another stream. */
export type EventBatch = { events: StoredEvent[]; pieces: PieceTexts };

/** The event a command is sent because of. */
export type Cause = { id: string; timestamp: number };

/** What the Aggregate DO of an ID answers. */
export type AggregateRpc = {
  /** Answers once the commands that the events lead to were sent too, or the first attempt to send them failed. */
  dispatch: (target: Target, command: AnyCommand, actor: Actor) => Promise<DispatchResult>;
  /** Handles a command that an event of another ID led to, without waiting for those it leads to itself. */
  dispatchEffect: (target: Target, command: AnyCommand, pieces?: PieceTexts) => Promise<DispatchResult>;
  /** Tells that `follower` follows this ID from now on, or no longer. */
  setFollower: (follower: string, follows: boolean) => Promise<void>;
  /**
   * Tells a document the first line of `chunk`, one of its text chunks, as `cause` left it, for the name its referent
   * derives.
   */
  setLeadingLine: (document: string, chunk: string, line: string, cause: Cause) => Promise<void>;
  load: (target: Target) => Promise<Loaded>;
  /** The next events of `stream` after revision `after`, as many as one answer holds; none at its end. */
  eventsAfter: (stream: string, after: number) => Promise<EventBatch>;
};

/** `gap`: `stream` is held up to the revision before `expected`, and none of the events were taken. */
export type Receipt = { ok: true } | { ok: false; error: { kind: "gap"; stream: string; expected: number } };

/**
 * That the stream of `id` answers `query` about the ID this is sent to, or no longer, as of its event `revision`.
 * `piece` is the one its text end starts in.
 */
export type ReferenceRecord = { query: DiscoveryQuery["kind"]; id: string; revision: number; present: boolean; piece?: string };

/** What the Projection DO of an ID answers. */
export type ProjectionRpc = {
  /** Takes events of the ID's streams, sent at least once, and skips those it holds. */
  receive: (batch: EventBatch) => Promise<Receipt>;
  /** Takes a reference to `id`, this ID, in any order, and keeps the latest of each. */
  refer: (id: string, record: ReferenceRecord) => Promise<void>;
  /** `undefined` when `actor` may not read `target`, or there is no such stream. */
  read: (target: Target, actor: Actor) => Promise<Loaded | undefined>;
  readTopic: (topic: Topic, actor: Actor) => Promise<TopicRead>;
  /** `target` as last received, for deciding who may read; it checks no reader. */
  load: (target: Target) => Promise<Loaded>;
  /**
   * What decides who may read by `id`, this ID, as last received. From now on, the Fanout DO of `watcher` is told when
   * it changes, and, when that is of this ID too, is published every change.
   */
  watch: (id: string, watcher: string) => Promise<{ assignment: Loaded; access: Loaded }>;
};

/** What the Fanout DO of an ID answers. */
export type FanoutRpc = {
  /** Once it resolves, a change of `topics` that is not in a read made after it is pushed to `connection`. */
  subscribe: (connection: string, actor: Actor, topics: readonly Topic[]) => Promise<void>;
  unsubscribe: (connection: string, topics: readonly Topic[]) => Promise<void>;
  /** Passes `push` on to the subscribers that may read its topic. Answers whether anyone subscribes to the ID. */
  publish: (push: Push) => Promise<boolean>;
  /** Decides again who may read, after a change at `watched`. Answers whether it still depends on that. */
  reconsider: (watched: string) => Promise<boolean>;
};

/** What the Realtime DO of a connection answers. */
export type RealtimeRpc = {
  /** Whether the connection is open, so that `push` was sent. */
  push: (push: Push) => Promise<boolean>;
  /** Closes the connection, as the session it was opened with ended. */
  end: () => Promise<void>;
};

/** A session of a user. `browser` is the `User-Agent` it began with, and `used` is exact to a day. */
export type SessionSummary = { id: string; browser: string; began: number; used: number };

/** What the User DO of a user answers. */
export type UserRpc = {
  /** Begins a session of the user, who is called `name` from now on. `secret` is told this once. */
  signIn: (name: string, browser: string) => Promise<{ session: string; secret: string }>;
  /** The user, if `session` has not ended and `secret` is its own. Counts as a use of it. */
  resume: (session: string, secret: string) => Promise<{ name: string } | undefined>;
  /** The latest used first. */
  sessions: () => Promise<SessionSummary[]>;
  /** Ends each of `sessions`, and closes the connections opened with it. */
  end: (sessions: readonly string[]) => Promise<void>;
  /** Tells that `connection` was opened with `session`. Answers whether the session is there still. */
  connected: (connection: string, session: string) => Promise<boolean>;
  disconnected: (connection: string) => Promise<void>;
};

// The types that a stub derives from a class replace `unknown` payloads by `never`, so the contracts are named here.

/** */
export const aggregateOf = (env: Env, id: string): AggregateRpc => env.AGGREGATE.getByName(id) as unknown as AggregateRpc;

/** */
export const projectionOf = (env: Env, id: string): ProjectionRpc => env.PROJECTION.getByName(id) as unknown as ProjectionRpc;

/** */
export const fanoutOf = (env: Env, id: string): FanoutRpc => env.FANOUT.getByName(id) as unknown as FanoutRpc;

/** */
export const realtimeOf = (env: Env, connection: string): RealtimeRpc =>
  env.REALTIME.getByName(connection) as unknown as RealtimeRpc;

/** */
export const userOf = (env: Env, id: string): UserRpc => env.USER.getByName(id) as unknown as UserRpc;

/** The target whose stream is named `stream`. */
export const targetOf = (stream: string): Target => {
  const at = stream.indexOf(":");
  return { kind: stream.slice(0, at), id: stream.slice(at + 1) };
};
