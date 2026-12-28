import { DurableObject } from "cloudflare:workers";

import { randomSecret, sha256 } from "./Digest";
import { realtimeOf, type Env, type SessionSummary, type UserRpc } from "./Env";

const day = 24 * 60 * 60 * 1000;

/** How long after its last use a session ends, in milliseconds. */
const lifetime = 30 * day;

/** `hash` is that of the secret, which is not kept. */
type Session = Omit<SessionSummary, "id"> & { hash: string };

const sessionKey = (id: string) => `session/${id}`;
const connectionKey = (id: string) => `connection/${id}`;

/**
 * Keeps the name of one user and their sessions, one for each browser they signed in with, with the connections open in
 * each. A browser may name any user, so asking about a session stores nothing unless it is there.
 */
export class UserDO extends DurableObject<Env> implements UserRpc {
  private readonly kv = this.ctx.storage.kv;

  async signIn(name: string, browser: string): Promise<{ session: string; secret: string }> {
    const session = crypto.randomUUID();
    const secret = randomSecret();
    const hash = await sha256(secret);
    const now = Date.now();
    this.kv.put("name", name);
    this.kv.put<Session>(sessionKey(session), { hash, browser, began: now, used: now });
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(now + lifetime);
    return { session, secret };
  }

  async resume(session: string, secret: string): Promise<{ name: string } | undefined> {
    const hash = await sha256(secret);
    const held = this.current(session);
    if (!held || held.hash !== hash) return undefined;
    const now = Date.now();
    if (now - held.used >= day) this.kv.put<Session>(sessionKey(session), { ...held, used: now });
    return { name: this.kv.get<string>("name") ?? "" };
  }

  async sessions(): Promise<SessionSummary[]> {
    return this.all()
      .filter(({ id }) => this.current(id) !== undefined)
      .map(({ id, browser, began, used }) => ({ id, browser, began, used }))
      .sort((a, b) => b.used - a.used || b.began - a.began);
  }

  async end(sessions: readonly string[]): Promise<void> {
    for (const session of sessions) this.kv.delete(sessionKey(session));
    const connections = [...this.kv.list<string>({ prefix: connectionKey("") })]
      .filter(([, session]) => sessions.includes(session))
      .map(([key]) => key.slice(connectionKey("").length));
    await Promise.all(connections.map(async (connection) => {
      await realtimeOf(this.env, connection).end();
      this.kv.delete(connectionKey(connection));
    }));
  }

  async connected(connection: string, session: string): Promise<boolean> {
    if (!this.current(session)) return false;
    this.kv.put(connectionKey(connection), session);
    return true;
  }

  async disconnected(connection: string): Promise<void> {
    this.kv.delete(connectionKey(connection));
  }

  /** Ends the sessions not used for their lifetime, whose connections may be open still. */
  override async alarm(): Promise<void> {
    await this.end(this.all().filter(({ id }) => !this.current(id)).map(({ id }) => id));
    const used = this.all().map((session) => session.used);
    if (used.length > 0) await this.ctx.storage.setAlarm(Math.min(...used) + lifetime);
  }

  private all(): (Session & { id: string })[] {
    return [...this.kv.list<Session>({ prefix: sessionKey("") })].map(([key, session]) => ({ ...session, id: key.slice(sessionKey("").length) }));
  }

  private current(id: string): Session | undefined {
    const session = this.kv.get<Session>(sessionKey(id));
    return session && Date.now() - session.used < lifetime ? session : undefined;
  }
}
