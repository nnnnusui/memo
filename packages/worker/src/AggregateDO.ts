import { DurableObject } from "cloudflare:workers";

import { createAccessControl } from "@/command/AccessControl";
import { aggregates, stateVersion } from "@/core/app/common/aggregates";
import { createCommandBus, type DispatchResult, type Loader } from "@/shared/core/app/server/CommandBus";
import { Actor } from "@/shared/core/es/Actor";
import type { Loaded } from "@/shared/core/es/runtime/Aggregate";
import type { AnyCommand, Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import { aggregateOf, projectionOf, targetOf, type AggregateRpc, type Env } from "./Env";
import { createLaneRunner, retryDelay } from "./LaneRunner";
import { createSqliteEventStore } from "./SqliteEventStore";

/**
 * Decides the commands to one ID and stores their events: the streams of the ID itself and of its assignment. What it
 * reads of another ID it asks that ID's Aggregate DO, which answers with its latest.
 *
 * The events are sent on in two lanes, so that one that fails holds back only itself: the commands they lead to, to the
 * Aggregate DOs of those, and the events, to the Projection DO of this ID. Storing an event sets the alarm that runs
 * both, and a lane that fails is run again, later each time.
 *
 * A reassignment does not go on to the IDs that follow this one.
 */
export class AggregateDO extends DurableObject<Env> implements AggregateRpc {
  private readonly store = createSqliteEventStore({
    storage: this.ctx.storage,
    aggregates,
    stateVersion,
    appended: () => void this.ctx.storage.setAlarm(Date.now()),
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
      const receipt = await projectionOf(this.env, id).receive(events);
      if (receipt.ok) this.projection.consumed(events.at(-1)!);
      else this.projection.rewind(receipt.error.stream, receipt.error.expected);
    },
  });

  async dispatch(target: Target, command: AnyCommand, actor: Actor): Promise<DispatchResult> {
    const result = await this.partsFor(target.id).bus.dispatch(target, command, actor);
    if (result.ok) await this.runEffects();
    return result;
  }

  async dispatchEffect(target: Target, command: AnyCommand): Promise<DispatchResult> {
    return this.partsFor(target.id).bus.dispatch(target, command, Actor.system);
  }

  async load(target: Target): Promise<Loaded> {
    return this.store.load(target);
  }

  async eventsAfter(stream: string, after: number): Promise<StoredEvent[]> {
    return this.store.page(stream, after);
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

  /** The bus and the access control of this DO, whose ID is `id`. */
  private partsFor(id: string) {
    const load: Loader = (target) => (target.id === id ? this.store.load(target) : aggregateOf(this.env, target.id).load(target));
    const access = createAccessControl({ load, followersOf: () => [] });
    return { access, bus: createCommandBus({ store: this.store, aggregates, load, authorize: access.authorize }) };
  }

  /** Sends the commands `event` leads to. One that is refused would be refused again, so it is not kept. */
  private async sendEffects(event: StoredEvent): Promise<void> {
    const { id } = targetOf(event.stream);
    const { access, bus } = this.partsFor(id);
    for (const { target, command } of await access.effects(event)) {
      const result = target.id === id
        ? await bus.dispatch(target, command, Actor.system)
        : await aggregateOf(this.env, target.id).dispatchEffect(target, command);
      if (!result.ok) console.warn("an effect was refused", target, command.kind, result.error);
    }
  }
}
