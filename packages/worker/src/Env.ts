import type { DispatchResult } from "@/shared/core/app/server/CommandBus";
import type { Actor } from "@/shared/core/es/Actor";
import type { Loaded } from "@/shared/core/es/runtime/Aggregate";
import type { AnyCommand, Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

/** The Durable Objects the Worker is bound to, one of each for every ID. */
export type Env = {
  AGGREGATE: DurableObjectNamespace;
  PROJECTION: DurableObjectNamespace;
};

/** The text of pieces, by their IDs. */
export type PieceTexts = Readonly<Record<string, string>>;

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
  eventsAfter: (stream: string, after: number) => Promise<StoredEvent[]>;
};

/** `gap`: `stream` is held up to the revision before `expected`, and none of the events were taken. */
export type Receipt = { ok: true } | { ok: false; error: { kind: "gap"; stream: string; expected: number } };

/** What the Projection DO of an ID answers. */
export type ProjectionRpc = {
  /** Takes events of the ID's streams, sent at least once, and skips those it holds. */
  receive: (events: readonly StoredEvent[]) => Promise<Receipt>;
  /** `undefined` when `actor` may not read `target`, or there is no such stream. */
  read: (target: Target, actor: Actor) => Promise<Loaded | undefined>;
  /** `target` as last received, for deciding who may read; it checks no reader. */
  load: (target: Target) => Promise<Loaded>;
};

// The types that a stub derives from a class replace `unknown` payloads by `never`, so the contracts are named here.

/** */
export const aggregateOf = (env: Env, id: string): AggregateRpc => env.AGGREGATE.getByName(id) as unknown as AggregateRpc;

/** */
export const projectionOf = (env: Env, id: string): ProjectionRpc => env.PROJECTION.getByName(id) as unknown as ProjectionRpc;

/** The target whose stream is named `stream`. */
export const targetOf = (stream: string): Target => {
  const at = stream.indexOf(":");
  return { kind: stream.slice(0, at), id: stream.slice(at + 1) };
};
