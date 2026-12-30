import { DurableObject } from "cloudflare:workers";

import { aggregates, stateVersion } from "@/core/app/common/aggregates";
import type { HistoryRequest } from "@/core/app/common/HistoryRequest";
import type { PastBodyRequest } from "@/core/app/common/PastBodyRequest";
import { isAnswerKind, type Push, type Topic, type TopicRead } from "@/core/app/common/Topic";
import type { AccessState } from "@/core/authz/Access";
import type { AssignmentState } from "@/core/authz/Assignment";
import { canRead } from "@/core/authz/Policy";
import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import type { DiscoveryQuery } from "@/core/domain/readModel/DiscoveryIndex";
import { History, type HistoryPage } from "@/core/domain/readModel/History";
import { PastBody, type PastState } from "@/core/domain/readModel/PastBody";
import { referencesOf } from "@/core/domain/readModel/References";
import type { Actor } from "@/shared/core/es/Actor";
import { Loaded } from "@/shared/core/es/runtime/Aggregate";
import { streamOf, targetOf, type Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import {
  aggregateOf, fanoutOf, projectionOf,
  type Env, type EventBatch, type PieceTexts, type ProjectionRpc, type Receipt, type ReferenceRecord,
} from "./Env";
import { createOutgoing } from "./Outgoing";
import { createReferenceTable } from "./ReferenceTable";
import { createStateTable } from "./StateTable";

/**
 * `refer`: `record` is about the ID `to`. `reconsider`: who may read the topics of `to` may have changed, with the
 * assignment or the access of `watched`.
 */
type Message
  = | { kind: "refer"; to: string; record: ReferenceRecord }
    | { kind: "reconsider"; to: string; watched: string };

/**
 * The states that `events` leave behind. Those of a link in between count too, so that a text chunk is told of a link
 * that is deleted by the time it hears of it.
 */
const passedStates = (target: Target, held: Loaded, events: readonly StoredEvent[]): unknown[] => {
  if (target.kind !== "link") return [held.state];
  const passed = [held];
  for (const event of events.slice(0, -1)) passed.push(Loaded.fold(aggregates.link, passed.at(-1)!, [event]));
  return passed.map(({ state }) => state);
};

/** How many of the latest commands of a stream are named with its state. */
const namedCommands = 64;

export class ProjectionDO extends DurableObject<Env> implements ProjectionRpc {
  private readonly states = createStateTable(this.ctx.storage, stateVersion);

  private readonly references = createReferenceTable(this.ctx.storage);

  private readonly outgoing = createOutgoing<Message>({ storage: this.ctx.storage, send: (message) => this.send(message) });

  private readonly sql = this.ctx.storage.sql;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS pieces (id TEXT PRIMARY KEY, text TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS commands (stream TEXT NOT NULL, revision INTEGER NOT NULL, id TEXT NOT NULL, PRIMARY KEY (stream, revision));
      CREATE TABLE IF NOT EXISTS watchers (id TEXT PRIMARY KEY, generation INTEGER NOT NULL);
    `);
  }

  async receive({ events, pieces }: EventBatch): Promise<Receipt> {
    const streams = new Set(events.map((event) => event.stream));
    for (const stream of streams) await this.refresh(stream);

    // From here to the writes nothing is awaited, so no other call changes the states between the check and them.
    const next: { stream: string; held: Loaded; loaded: Loaded; added: StoredEvent[] }[] = [];
    for (const stream of streams) {
      const held = this.held(stream);
      const { revision } = held.facts;
      const added = events.filter((event) => event.stream === stream && event.revision > revision);
      if (added.length === 0) continue;
      if (added[0]!.revision !== revision + 1) return { ok: false, error: { kind: "gap", stream, expected: revision + 1 } };
      next.push({ stream, held, added, loaded: Loaded.fold(aggregates[targetOf(stream).kind], held, added) });
    }
    for (const { stream, held, loaded, added } of next) {
      this.states.write(stream, loaded);
      this.keepTexts(added, pieces);
      this.keepCommands(stream, added);
      this.noteChanges(targetOf(stream), held, loaded, added);
    }

    for (const { stream, added } of next) await this.publish({ kind: "events", topic: stream, events: added, pieces });
    await this.outgoing.flush();
    return { ok: true };
  }

  async refer(id: string, record: ReferenceRecord): Promise<void> {
    const before = this.references.get(record.query, record.id);
    const { taken, changed } = this.references.put(record);
    if (taken) this.passOn(id, record, before?.piece);
    if (changed) await this.publish({ kind: "answer", topic: `${record.query}:${id}`, ...this.references.answer(record.query) });
    // Not awaited: text moved back and forth passes a reference in a circle, whose members would wait on each other.
    void this.outgoing.flush();
  }

  async read(target: Target, actor: Actor): Promise<Loaded | undefined> {
    if (!(await this.readable(target, actor))) return undefined;
    const loaded = await this.load(target);
    return loaded.facts.revision === 0 ? undefined : loaded;
  }

  async readTopic(topic: Topic, actor: Actor): Promise<TopicRead> {
    const target = targetOf(topic);
    if (!(await this.readable(target, actor))) return { kind: "unreadable" };
    if (isAnswerKind(target.kind)) return { kind: "answer", ...this.references.answer(target.kind as DiscoveryQuery["kind"]) };
    const { state, facts } = await this.load(target);
    return {
      kind: "state",
      state,
      revision: facts.revision,
      commands: this.sql.exec<{ id: string }>("SELECT id FROM commands WHERE stream = ?", topic).toArray().map((row) => row.id),
      pieces: target.kind === "textChunk" ? this.texts() : {},
    };
  }

  async history(request: HistoryRequest, actor: Actor): Promise<HistoryPage | undefined> {
    const { document } = request;
    if (!(await this.readable({ kind: "document", id: document }, actor))) return undefined;
    return History.page({
      ...request,
      read: (stream, before) => {
        const { id } = targetOf(stream);
        return id === document
          ? aggregateOf(this.env, id).eventsBefore(stream, before)
          : projectionOf(this.env, id).eventsBefore(stream, before, actor);
      },
      linksEverOf: (chunk) => projectionOf(this.env, chunk).linksEverOf(chunk, actor),
    });
  }

  async linksEverOf(chunk: string, actor: Actor): Promise<string[]> {
    return (await this.readable({ kind: "textChunk", id: chunk }, actor)) ? this.references.ever("linksOfChunk") : [];
  }

  async eventsBefore(stream: string, before: number | undefined, actor: Actor): Promise<StoredEvent[]> {
    const target = targetOf(stream);
    return (await this.readable(target, actor)) ? aggregateOf(this.env, target.id).eventsBefore(stream, before) : [];
  }

  async pastBody(request: PastBodyRequest, actor: Actor): Promise<PastBody | undefined> {
    return PastBody.read({
      ...request,
      read: (target, at) => (target.id === request.document
        ? this.pastState(target, at, actor)
        : projectionOf(this.env, target.id).pastState(target, at, actor)),
      linksEverOf: (chunk) => projectionOf(this.env, chunk).linksEverOf(chunk, actor),
    });
  }

  async pastState(target: Target, at: number, actor: Actor): Promise<PastState | undefined> {
    return (await this.readable(target, actor)) ? aggregateOf(this.env, target.id).pastState(target, at) : undefined;
  }

  async load(target: Target): Promise<Loaded> {
    const stream = streamOf(target);
    await this.refresh(stream);
    return this.held(stream);
  }

  async watch(id: string, watcher: string): Promise<{ assignment: Loaded; access: Loaded }> {
    this.sql.exec("INSERT INTO watchers (id, generation) VALUES (?, 1) ON CONFLICT DO UPDATE SET generation = generation + 1", watcher);
    return { assignment: await this.load({ kind: "assignment", id }), access: await this.load({ kind: "access", id }) };
  }

  override async alarm(): Promise<void> {
    await this.outgoing.flush();
  }

  private held(stream: string): Loaded {
    const held = this.states.read(stream);
    return held.kind === "held" ? held.loaded : Loaded.empty;
  }

  private readable(target: Target, actor: Actor): Promise<boolean> {
    const load = (asked: Target): Promise<Loaded> =>
      asked.id === target.id ? this.load(asked) : projectionOf(this.env, asked.id).load(asked);
    return canRead({
      assignment: async (id) => (await load({ kind: "assignment", id })).state as AssignmentState | undefined,
      access: async (id) => (await load({ kind: "access", id })).state as AccessState | undefined,
    }, actor, target);
  }

  private texts(): Record<string, string> {
    const rows = this.sql.exec<{ id: string; text: string }>("SELECT id, text FROM pieces").toArray();
    return Object.fromEntries(rows.map(({ id, text }) => [id, text]));
  }

  private keepTexts(events: readonly StoredEvent[], placed: PieceTexts): void {
    const written = events.filter((event) => event.kind === "textWritten")
      .map((event) => (event.payload as { piece: { id: string; text: string } }).piece);
    for (const [id, text] of [...Object.entries(placed), ...written.map((piece) => [piece.id, piece.text] as const)]) {
      this.sql.exec("INSERT OR IGNORE INTO pieces (id, text) VALUES (?, ?)", id, text);
    }
  }

  private keepCommands(stream: string, events: readonly StoredEvent[]): void {
    for (const { revision, metadata } of events.slice(-namedCommands)) {
      if (metadata.causationId === undefined) continue;
      this.sql.exec("INSERT OR IGNORE INTO commands (stream, revision, id) VALUES (?, ?, ?)", stream, revision, metadata.causationId);
    }
    this.sql.exec("DELETE FROM commands WHERE stream = ? AND revision <= ?", stream, events.at(-1)!.revision - namedCommands);
  }

  /** Has to run in the turn that writes the state of `target`. */
  private noteChanges(target: Target, held: Loaded, loaded: Loaded, events: readonly StoredEvent[]): void {
    const { id } = target;
    const { revision } = loaded.facts;
    const after = referencesOf(target, loaded.state);
    const gone = passedStates(target, held, events).flatMap((state) => referencesOf(target, state))
      .filter((before) => !after.some(({ query, to }) => query === before.query && to === before.to));
    for (const [references, present] of [[after, true], [gone, false]] as const) {
      for (const { to, ...reference } of references) this.putReference(to, { ...reference, id, revision, present });
    }

    if (target.kind === "assignment" || target.kind === "access") {
      for (const { id: to } of this.sql.exec<{ id: string }>("SELECT id FROM watchers").toArray()) {
        this.outgoing.put(`reconsider/${to}`, { kind: "reconsider", to, watched: id });
      }
    }
    if (target.kind === "textChunk" && events.some((event) => event.kind === "rangeMovedOut")) {
      const moved = new Set((loaded.state as TextChunkState).placement
        .filter(({ state }) => state.kind === "movedOut").map(({ span }) => span.piece as string));
      for (const record of this.references.inPieces("linksOfChunk", moved)) this.passOn(id, record, undefined);
    }
  }

  private putReference(to: string, record: ReferenceRecord): void {
    this.outgoing.put(`${record.query}/${to}/${record.id}`, { kind: "refer", to, record });
  }

  /**
   * Passes `record`, a link from the text chunk `chunk`, on to where the text of its piece was moved. Where that of
   * `before`, the piece it had until now, was moved is told that it is gone from there.
   */
  private passOn(chunk: string, record: ReferenceRecord, before: string | undefined): void {
    if (record.query !== "linksOfChunk") return;
    const placement = (this.held(`textChunk:${chunk}`).state as TextChunkState | undefined)?.placement ?? [];
    const movedTo = (piece: string | undefined): Set<string> =>
      new Set(placement.flatMap(({ span, state }) => (span.piece === piece && state.kind === "movedOut" ? [state.to] : [])));
    const now = movedTo(record.piece);
    for (const to of now) this.putReference(to, record);
    for (const to of movedTo(before)) if (!now.has(to)) this.putReference(to, { ...record, present: false });
  }

  private async send(message: Message): Promise<void> {
    const { to } = message;
    if (message.kind === "refer") {
      await projectionOf(this.env, to).refer(to, message.record);
      return;
    }
    await this.whileWatched(to, () => fanoutOf(this.env, to).reconsider(message.watched));
  }

  /** Ends the watch once `tell` answers that it need not go on. */
  private async whileWatched(watcher: string, tell: () => Promise<boolean>): Promise<void> {
    const row = this.sql.exec<{ generation: number }>("SELECT generation FROM watchers WHERE id = ?", watcher).toArray()[0];
    if (!row || await tell()) return;
    // One that began to watch again meanwhile has a later generation, and stays.
    this.sql.exec("DELETE FROM watchers WHERE id = ? AND generation = ?", watcher, row.generation);
  }

  /** A push that is lost is found by the client, by a gap. */
  private async publish(push: Push): Promise<void> {
    const { id } = targetOf(push.topic);
    try {
      await this.whileWatched(id, () => fanoutOf(this.env, id).publish(push));
    } catch (error) {
      console.warn("a push was lost", push.topic, error);
    }
  }

  /**
   * The state is written once it is whole, so that no read sees the stream as it was long ago, such as an access before
   * a revocation.
   */
  private async refresh(stream: string): Promise<void> {
    if (this.states.read(stream).kind !== "stale") return;
    const { kind, id } = targetOf(stream);
    let loaded = Loaded.empty;
    for (;;) {
      const { events, pieces } = await aggregateOf(this.env, id).eventsAfter(stream, loaded.facts.revision);
      if (events.length === 0) break;
      loaded = Loaded.fold(aggregates[kind], loaded, events);
      this.keepTexts(events, pieces);
      this.keepCommands(stream, events);
    }
    if (this.held(stream).facts.revision < loaded.facts.revision) this.states.write(stream, loaded);
  }
}
