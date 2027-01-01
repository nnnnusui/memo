import { DurableObject } from "cloudflare:workers";

import { createAccessControl } from "@/command/AccessControl";
import { aggregates, stateVersion } from "@/core/app/common/aggregates";
import { CrossChunkMove } from "@/core/domain/editing/CrossChunkMove";
import { PastBody, type PastState } from "@/core/domain/readModel/PastBody";
import { EmbeddedSection } from "@/core/domain/model/EmbeddedSection";
import { MovedBlock } from "@/core/domain/model/MovedBlock";
import { createCommandBus, type DispatchResult, type Loader } from "@/shared/core/app/server/CommandBus";
import { runProcess } from "@/shared/core/app/server/ProcessRunner";
import { Actor } from "@/shared/core/es/Actor";
import type { Loaded } from "@/shared/core/es/runtime/Aggregate";
import { Command, streamOf, targetOf, type AnyCommand, type Target } from "@/shared/core/es/runtime/Command";
import type { ProcessCommand, ProcessManager } from "@/shared/core/es/runtime/Process";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import { aggregateOf, projectionOf, type AggregateRpc, type Cause, type Env, type EventBatch, type PieceTexts } from "./Env";
import { createFollowers } from "./Followers";
import { createLaneRunner, retryDelay } from "./LaneRunner";
import { createNameSource } from "./NameSource";
import { createPlacedPieces } from "./PlacedPieces";
import { createSqliteEventStore } from "./SqliteEventStore";

const processes: readonly ProcessManager<any>[] = [CrossChunkMove, EmbeddedSection, MovedBlock];

export class AggregateDO extends DurableObject<Env> implements AggregateRpc {
  private readonly store = createSqliteEventStore({
    storage: this.ctx.storage,
    aggregates,
    stateVersion,
    appended: () => void this.ctx.storage.setAlarm(Date.now()),
  });

  private readonly followers = createFollowers(this.ctx.storage);

  private readonly pieces = createPlacedPieces(this.ctx.storage);

  private readonly names = createNameSource({
    storage: this.ctx.storage,
    load: this.store.load,
    textOf: this.pieces.textOf,
    sendLine: (document, chunk, line, cause) => aggregateOf(this.env, document).setLeadingLine(document, chunk, line, cause),
    sendName: (referent, command) => aggregateOf(this.env, referent).dispatchEffect({ kind: "referent", id: referent }, command),
  });

  private readonly effects = this.store.lane("effects");

  private readonly projection = this.store.lane("projection");

  private readonly runEffects = createLaneRunner({
    lane: this.effects,
    limit: 1,
    consume: async (events) => {
      for (const event of events) {
        await this.sendEffects(event);
        this.effects.consumed(event);
      }
    },
  });

  private readonly runProjection = createLaneRunner({
    lane: this.projection,
    consume: async (events) => {
      const { id } = targetOf(events[0]!.stream);
      const receipt = await projectionOf(this.env, id).receive({ events: [...events], pieces: this.pieces.placedIn(events) });
      if (receipt.ok) this.projection.consumed(events.at(-1)!);
      else this.projection.rewind(receipt.error.stream, receipt.error.expected);
    },
  });

  async dispatch(target: Target, command: AnyCommand, actor: Actor): Promise<DispatchResult> {
    const result = await this.partsFor(target.id).bus.dispatch(target, command, actor);
    if (result.ok) await this.runEffects();
    return result;
  }

  async dispatchEffect(target: Target, command: AnyCommand, pieces: PieceTexts = {}): Promise<DispatchResult> {
    // Kept first, so that whoever is sent the event finds the text it places.
    this.pieces.keep(pieces);
    return this.partsFor(target.id).bus.dispatch(target, command, Actor.system);
  }

  async setFollower(follower: string, follows: boolean): Promise<void> {
    this.followers.set(follower, follows);
  }

  async setLeadingLine(document: string, chunk: string, line: string, cause: Cause): Promise<void> {
    await this.names.setLine(document, chunk, line, cause);
  }

  async load(target: Target): Promise<Loaded> {
    return this.store.load(target);
  }

  async eventsAfter(stream: string, after: number): Promise<EventBatch> {
    const events = this.store.page(stream, after);
    return { events, pieces: this.pieces.placedIn(events) };
  }

  async eventsBefore(stream: string, before: number | undefined): Promise<StoredEvent[]> {
    return this.store.pageBefore(stream, before);
  }

  async pastState(target: Target, at: number): Promise<PastState> {
    return PastBody.stateOf({ target, events: await this.store.read(streamOf(target)), at, textOf: this.pieces.textOf });
  }

  /** Never throws, as the platform gives an alarm up after a few failures. */
  override async alarm(): Promise<void> {
    const results = await Promise.all([this.runEffects(), this.runProjection()]);
    const delays = results.filter(({ failures }) => failures > 0).map(({ failures }) => retryDelay(failures));
    // An event stored meanwhile has set an alarm of its own, which is sooner.
    if (delays.length > 0 && (await this.ctx.storage.getAlarm()) === null) {
      await this.ctx.storage.setAlarm(Date.now() + Math.min(...delays));
    }
  }

  /** `id` is the ID of this DO. */
  private partsFor(id: string) {
    const load: Loader = (target) => (target.id === id ? this.store.load(target) : aggregateOf(this.env, target.id).load(target));
    const access = createAccessControl({ load, followersOf: () => this.followers.all() });
    return { access, bus: createCommandBus({ store: this.store, aggregates, load, authorize: access.authorize }) };
  }

  /** A command that is refused would be refused again, so it is not kept. */
  private async sendEffects(event: StoredEvent): Promise<void> {
    const { id } = targetOf(event.stream);
    const { access, bus } = this.partsFor(id);

    const send = async (target: Target, command: AnyCommand): Promise<DispatchResult> => {
      const result = target.id === id
        ? await bus.dispatch(target, command, Actor.system)
        : await aggregateOf(this.env, target.id).dispatchEffect(target, command, this.pieces.placedBy(command));
      if (!result.ok) console.warn("an effect was refused", target, command.kind, result.error);
      return result;
    };

    // Before the effects compare the assignment with that of the ID it follows: a reassignment of that one either is
    // found then, or finds this follower.
    await this.followers.follow(event, (followed, follows) => aggregateOf(this.env, followed).setFollower(id, follows));
    for (const { target, command } of await access.effects(event)) await send(target, command);
    for (const process of processes) {
      await runProcess({
        process,
        start: event,
        send: (command: ProcessCommand, correlationId) => send(command.target, Command.create(command.kind, command.payload, {
          idempotencyKey: command.idempotencyKey, correlationId, now: event.metadata.timestamp,
        })),
      });
    }
    await this.names.follow(event);
  }
}
