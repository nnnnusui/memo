import { DurableObject } from "cloudflare:workers";

import type { Push, Topic } from "@/core/app/common/Topic";
import type { AccessState } from "@/core/authz/Access";
import type { AssignmentState } from "@/core/authz/Assignment";
import { canRead } from "@/core/authz/Policy";
import type { Actor } from "@/shared/core/es/Actor";

import { projectionOf, realtimeOf, targetOf, type Env, type FanoutRpc } from "./Env";

type Row = { connection: string; topic: Topic; actor: string; allowed: number | null };

/**
 * Keeps who subscribes to the topics of one ID, and passes on what its Projection DO publishes to those who may read
 * it. Whether each may is kept too, and decided again when the assignment of the ID or the access it names changes,
 * which the Projection DOs of both tell it at least once.
 */
export class FanoutDO extends DurableObject<Env> implements FanoutRpc {
  private readonly sql = this.ctx.storage.sql;

  private last: Promise<void> = Promise.resolve();

  private next: Promise<void> | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // `allowed` is null until it is first decided, which nobody is told, as whoever subscribes then reads.
    this.sql.exec(`CREATE TABLE IF NOT EXISTS subscriptions (
      connection TEXT NOT NULL, topic TEXT NOT NULL, actor TEXT NOT NULL, allowed INTEGER, PRIMARY KEY (connection, topic)
    )`);
  }

  async subscribe(connection: string, actor: Actor, topics: readonly Topic[]): Promise<void> {
    for (const topic of topics) {
      this.sql.exec("INSERT OR IGNORE INTO subscriptions (connection, topic, actor) VALUES (?, ?, ?)", connection, topic, JSON.stringify(actor));
    }
    await this.decideAgain();
  }

  async unsubscribe(connection: string, topics: readonly Topic[]): Promise<void> {
    for (const topic of topics) this.sql.exec("DELETE FROM subscriptions WHERE connection = ? AND topic = ?", connection, topic);
  }

  async publish(push: Push): Promise<boolean> {
    const rows = this.sql.exec<{ connection: string }>(
      "SELECT connection FROM subscriptions WHERE topic = ? AND allowed = 1", push.topic,
    ).toArray();
    await Promise.all(rows.map(({ connection }) => this.push(connection, push)));
    return this.sql.exec("SELECT 1 FROM subscriptions LIMIT 1").toArray().length > 0;
  }

  async reconsider(watched: string): Promise<boolean> {
    await this.decideAgain();
    return (this.ctx.storage.kv.get<string[]>("watched") ?? []).includes(watched);
  }

  /** Decides after the decision under way, if any, which may have read what has changed since. */
  private decideAgain(): Promise<void> {
    if (this.next) return this.next;
    const next = this.last.catch(() => {}).then(() => {
      this.next = undefined;
      return this.decide();
    });
    this.next = next;
    this.last = next;
    return next;
  }

  private async decide(): Promise<void> {
    const rows = this.sql.exec<Row>("SELECT connection, topic, actor, allowed FROM subscriptions").toArray();
    const watched = new Set<string>();
    if (rows.length > 0) {
      const { id } = targetOf(rows[0]!.topic);
      const watch = (at: string) => {
        watched.add(at);
        return projectionOf(this.env, at).watch(at, id);
      };
      const own = await watch(id);
      const assignment = own.assignment.state as AssignmentState | undefined;
      const accesses = new Map([[id, own.access.state as AccessState | undefined]]);
      if (assignment) accesses.set(assignment.access, (await watch(assignment.access)).access.state as AccessState | undefined);

      const load = { assignment: async () => assignment, access: async (access: string) => accesses.get(access) };
      for (const { connection, topic, actor, allowed } of rows) {
        const readable = await canRead(load, JSON.parse(actor) as Actor, targetOf(topic));
        if (allowed === (readable ? 1 : 0)) continue;
        this.sql.exec("UPDATE subscriptions SET allowed = ? WHERE connection = ? AND topic = ?", readable ? 1 : 0, connection, topic);
        if (allowed !== null) await this.push(connection, { kind: readable ? "resume" : "forget", topic });
      }
    }
    this.ctx.storage.kv.put("watched", [...watched]);
  }

  /** Pushes to `connection`, and drops its subscriptions when it is closed. */
  private async push(connection: string, push: Push): Promise<void> {
    try {
      if (await realtimeOf(this.env, connection).push(push)) return;
    } catch (error) {
      console.warn("a push was lost", push.topic, error);
      return;
    }
    this.sql.exec("DELETE FROM subscriptions WHERE connection = ?", connection);
  }
}
