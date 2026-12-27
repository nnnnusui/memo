import { DurableObject } from "cloudflare:workers";

import { aggregates, stateVersion } from "@/core/app/common/aggregates";
import type { AccessState } from "@/core/authz/Access";
import type { AssignmentState } from "@/core/authz/Assignment";
import { canRead } from "@/core/authz/Policy";
import type { Actor } from "@/shared/core/es/Actor";
import { Loaded } from "@/shared/core/es/runtime/Aggregate";
import { streamOf, type Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import { aggregateOf, projectionOf, targetOf, type Env, type ProjectionRpc, type Receipt } from "./Env";
import { createStateTable } from "./StateTable";

/**
 * Answers the reads of one ID from the states it keeps of its streams, built from the events it receives, so an answer
 * may be behind the Aggregate DO. A state kept as another version is built again from the events of the Aggregate DO.
 */
export class ProjectionDO extends DurableObject<Env> implements ProjectionRpc {
  private readonly states = createStateTable(this.ctx.storage, stateVersion);

  async receive(events: readonly StoredEvent[]): Promise<Receipt> {
    const streams = new Set(events.map((event) => event.stream));
    for (const stream of streams) await this.refresh(stream);

    // From here on nothing is awaited, so no other call changes the states between the check and the write.
    const next = new Map<string, Loaded>();
    for (const stream of streams) {
      const held = this.held(stream);
      const { revision } = held.facts;
      const added = events.filter((event) => event.stream === stream && event.revision > revision);
      if (added.length === 0) continue;
      if (added[0]!.revision !== revision + 1) return { ok: false, error: { kind: "gap", stream, expected: revision + 1 } };
      next.set(stream, Loaded.fold(aggregates[targetOf(stream).kind], held, added));
    }
    for (const [stream, loaded] of next) this.states.write(stream, loaded);
    return { ok: true };
  }

  async read(target: Target, actor: Actor): Promise<Loaded | undefined> {
    const load = (asked: Target): Promise<Loaded> =>
      asked.id === target.id ? this.load(asked) : projectionOf(this.env, asked.id).load(asked);
    const readable = await canRead({
      assignment: async (id) => (await load({ kind: "assignment", id })).state as AssignmentState | undefined,
      access: async (id) => (await load({ kind: "access", id })).state as AccessState | undefined,
    }, actor, target);
    if (!readable) return undefined;
    const loaded = await this.load(target);
    return loaded.facts.revision === 0 ? undefined : loaded;
  }

  async load(target: Target): Promise<Loaded> {
    const stream = streamOf(target);
    await this.refresh(stream);
    return this.held(stream);
  }

  private held(stream: string): Loaded {
    const held = this.states.read(stream);
    return held.kind === "held" ? held.loaded : Loaded.empty;
  }

  /**
   * Builds a stale state again. It is written once it is whole, so no read sees the stream as it was long ago, such
   * as an access before a revocation.
   */
  private async refresh(stream: string): Promise<void> {
    if (this.states.read(stream).kind !== "stale") return;
    const { kind, id } = targetOf(stream);
    let loaded = Loaded.empty;
    for (;;) {
      const events = await aggregateOf(this.env, id).eventsAfter(stream, loaded.facts.revision);
      if (events.length === 0) break;
      loaded = Loaded.fold(aggregates[kind], loaded, events);
    }
    if (this.held(stream).facts.revision < loaded.facts.revision) this.states.write(stream, loaded);
  }
}
