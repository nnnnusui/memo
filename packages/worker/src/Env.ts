import type { HistoryRequest } from "@/core/app/common/HistoryRequest";
import type { PastBodyRequest } from "@/core/app/common/PastBodyRequest";
import type { Push, Topic, TopicRead } from "@/core/app/common/Topic";
import type { DiscoveryQuery } from "@/core/domain/readModel/DiscoveryIndex";
import type { HistoryPage } from "@/core/domain/readModel/History";
import type { PastBody, PastState } from "@/core/domain/readModel/PastBody";
import type { DispatchResult } from "@/shared/core/app/server/CommandBus";
import type { Actor } from "@/shared/core/es/Actor";
import type { Loaded } from "@/shared/core/es/runtime/Aggregate";
import type { AnyCommand, Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

export type DurableObjects = {
  AGGREGATE: DurableObjectNamespace;
  PROJECTION: DurableObjectNamespace;
  FANOUT: DurableObjectNamespace;
  REALTIME: DurableObjectNamespace;
  USER: DurableObjectNamespace;
};

/** Of the clients that the owner of the server registered with the providers, if any. */
type ProviderClients = {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
};

export type Env = DurableObjects & ProviderClients;

export type PieceTexts = Readonly<Record<string, string>>;

/** `pieces` are those that `events` place from another stream. */
export type EventBatch = { events: StoredEvent[]; pieces: PieceTexts };

/** The event that a command is sent because of. */
export type Cause = { id: string; timestamp: number };

export type AggregateRpc = {
  /** Answers once the commands that the events lead to were sent too, or the first attempt to send them failed. */
  dispatch: (target: Target, command: AnyCommand, actor: Actor) => Promise<DispatchResult>;
  /** For a command that an event of another ID led to. Does not wait for those it leads to itself. */
  dispatchEffect: (target: Target, command: AnyCommand, pieces?: PieceTexts) => Promise<DispatchResult>;
  /** `follower` follows this ID. */
  setFollower: (follower: string, follows: boolean) => Promise<void>;
  /** `line` is the first of `chunk`, a text chunk of `document`, as `cause` left it. */
  setLeadingLine: (document: string, chunk: string, line: string, cause: Cause) => Promise<void>;
  load: (target: Target) => Promise<Loaded>;
  /** As many events as one answer holds; none at the end of the stream. */
  eventsAfter: (stream: string, after: number) => Promise<EventBatch>;
  /** As `eventsAfter`, the latest first. */
  eventsBefore: (stream: string, before: number | undefined) => Promise<StoredEvent[]>;
  /** Folds the stream from its start. */
  pastState: (target: Target, at: number) => Promise<PastState>;
};

/** `gap`: `stream` is held up to the revision before `expected`, and none of the events were taken. */
export type Receipt = { ok: true } | { ok: false; error: { kind: "gap"; stream: string; expected: number } };

/**
 * Whether the stream of `id` answers `query` about the ID this is sent to, as of its event `revision`. `piece` is the
 * one that its text end starts in.
 */
export type ReferenceRecord = { query: DiscoveryQuery["kind"]; id: string; revision: number; present: boolean; piece?: string };

export type ProjectionRpc = {
  /** Events may come more than once. */
  receive: (batch: EventBatch) => Promise<Receipt>;
  /** `id` is this ID. The records may come in any order, and the latest of each is kept. */
  refer: (id: string, record: ReferenceRecord) => Promise<void>;
  /** `undefined` when `actor` may not read `target`, or there is no such stream. */
  read: (target: Target, actor: Actor) => Promise<Loaded | undefined>;
  readTopic: (topic: Topic, actor: Actor) => Promise<TopicRead>;
  /** `document` is this ID. `undefined` when `actor` may not read it. */
  history: (request: HistoryRequest, actor: Actor) => Promise<HistoryPage | undefined>;
  /** `chunk` is this ID. The links whose text source is or ever was in it. None when `actor` may not read it. */
  linksEverOf: (chunk: string, actor: Actor) => Promise<string[]>;
  /** None when `actor` may not read `stream`. */
  eventsBefore: (stream: string, before: number | undefined, actor: Actor) => Promise<StoredEvent[]>;
  /** As `history`. */
  pastBody: (request: PastBodyRequest, actor: Actor) => Promise<PastBody | undefined>;
  /** `undefined` when `actor` may not read `target`. */
  pastState: (target: Target, at: number, actor: Actor) => Promise<PastState | undefined>;
  /** For deciding who may read, so it checks no reader itself. */
  load: (target: Target) => Promise<Loaded>;
  /**
   * `id` is this ID. From now on, the Fanout DO of `watcher` is told when what is returned changes, and, when that is
   * of this ID too, is published every change.
   */
  watch: (id: string, watcher: string) => Promise<{ assignment: Loaded; access: Loaded }>;
};

export type FanoutRpc = {
  /** Once it resolves, a change of `topics` that is not in a read made after it is pushed to `connection`. */
  subscribe: (connection: string, actor: Actor, topics: readonly Topic[]) => Promise<void>;
  unsubscribe: (connection: string, topics: readonly Topic[]) => Promise<void>;
  /** Answers whether anyone subscribes to the ID. */
  publish: (push: Push) => Promise<boolean>;
  /** Decides again who may read, after a change at `watched`. Answers whether it still depends on that. */
  reconsider: (watched: string) => Promise<boolean>;
};

export type RealtimeRpc = {
  /** Answers whether the connection is open, so that `push` was sent. */
  push: (push: Push) => Promise<boolean>;
  /** For when the session that the connection was opened with ends. */
  end: () => Promise<void>;
};

/** `browser` is the `User-Agent` that the session began with, and `used` is exact to a day. */
export type SessionSummary = { id: string; browser: string; began: number; used: number };

export type UserRpc = {
  /** The user is called `name` from now on. `secret` is told this once. */
  signIn: (name: string, browser: string) => Promise<{ session: string; secret: string }>;
  /** `undefined` when the session has ended or `secret` is not its own. Counts as a use of the session. */
  resume: (session: string, secret: string) => Promise<{ name: string } | undefined>;
  /** The latest used first. */
  sessions: () => Promise<SessionSummary[]>;
  /** Closes the connections opened with the sessions too. */
  end: (sessions: readonly string[]) => Promise<void>;
  /** Answers whether the session is there still. */
  connected: (connection: string, session: string) => Promise<boolean>;
  disconnected: (connection: string) => Promise<void>;
};

// The types that a stub derives from a class replace `unknown` payloads by `never`, so the contracts are named here.

export const aggregateOf = (env: Env, id: string): AggregateRpc => env.AGGREGATE.getByName(id) as unknown as AggregateRpc;

export const projectionOf = (env: Env, id: string): ProjectionRpc => env.PROJECTION.getByName(id) as unknown as ProjectionRpc;

export const fanoutOf = (env: Env, id: string): FanoutRpc => env.FANOUT.getByName(id) as unknown as FanoutRpc;

export const realtimeOf = (env: Env, connection: string): RealtimeRpc =>
  env.REALTIME.getByName(connection) as unknown as RealtimeRpc;

export const userOf = (env: Env, id: string): UserRpc => env.USER.getByName(id) as unknown as UserRpc;
