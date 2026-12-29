import { createValidate, type tags } from "typia";

import { aggregates } from "@/core/app/common/aggregates";
import type { HistoryRequest } from "@/core/app/common/HistoryRequest";
import type { PastBodyRequest } from "@/core/app/common/PastBodyRequest";
import { isAnswerKind, type Topic, type TopicRead } from "@/core/app/common/Topic";
import type { DocumentId } from "@/core/domain/id";
import type { HistoryCursor } from "@/core/domain/readModel/History";
import { Actor } from "@/shared/core/es/Actor";
import { targetOf, type AnyCommand, type Target } from "@/shared/core/es/runtime/Command";
import { Id } from "@/shared/type/struct/Id";

import { aggregateOf, fanoutOf, projectionOf, userOf, type Env } from "./Env";
import { guestOf } from "./Guest";
import { Login } from "./Login";
import { connectRequest } from "./RealtimeDO";
import { Session, userIdOf } from "./Session";

export { AggregateDO } from "./AggregateDO";
export { FanoutDO } from "./FanoutDO";
export { ProjectionDO } from "./ProjectionDO";
export { RealtimeDO } from "./RealtimeDO";
export { UserDO } from "./UserDO";

/** What the entry itself reads; the aggregate the command is sent to validates the rest. */
type CommandRequest = {
  target: { kind: string; id: string };
  command: { kind: string; payload: unknown; metadata: { id: string } };
};

const validateRequest = createValidate<CommandRequest>();

const validateGuest = createValidate<{ token?: string }>();

/**
 * Whom the headers of the prototype name, in a development build only: the user in `Development-User`, percent-encoded,
 * else the guest whose token is in `Guest-Token`.
 */
const namedActorOf = async (request: Request): Promise<Actor | undefined> => {
  if (!import.meta.env.DEV) return undefined;
  const user = request.headers.get("Development-User");
  if (user) return Actor.user(decodeURIComponent(user));
  const token = request.headers.get("Guest-Token");
  return token ? (await guestOf(token)).actor : undefined;
};

/** Whether `request` may change something for its cookie: a browser names the page that sends it, if not in a `GET`. */
const fromOwnPage = (request: Request, url: URL): boolean => {
  if (request.method === "GET" && request.headers.get("Upgrade") === null) return true;
  return [null, url.origin].includes(request.headers.get("Origin"));
};

const known = (target: Target): boolean => Object.hasOwn(aggregates, target.kind) && Id.is(target.id);

const refuse = (status: number, error: unknown): Response => Response.json({ error }, { status });

const handleCommand = async (request: Request, env: Env, actor: Actor): Promise<Response> => {
  const body = validateRequest(await request.json().catch(() => undefined));
  if (!body.success) return refuse(400, { kind: "invalid", issues: body.errors.map(({ path, expected }) => `${path}: expected ${expected}`) });
  const { target, command } = body.data;
  if (!known(target)) return refuse(400, { kind: "unknownTarget" });
  return Response.json(await aggregateOf(env, target.id).dispatch(target, command as AnyCommand, actor));
};

const handleRead = async (target: Target, env: Env, actor: Actor): Promise<Response> => {
  const loaded = known(target) ? await projectionOf(env, target.id).read(target, actor) : undefined;
  return loaded ? Response.json(loaded) : refuse(404, { kind: "notFound" });
};

const validateTopics = createValidate<{ connection: string; topics: Topic[] }>();

/** Asks each ID once `before` has resolved for it. */
const readTopics = async (
  env: Env, actor: Actor, topics: readonly Topic[], before: (id: string, topics: readonly Topic[]) => Promise<void> = async () => {},
): Promise<{ topic: Topic; read: TopicRead }[]> => {
  const ids = new Set(topics.map((topic) => targetOf(topic).id));
  const answers = await Promise.all([...ids].map(async (id) => {
    const own = topics.filter((topic) => targetOf(topic).id === id);
    await before(id, own);
    return Promise.all(own.map(async (topic) => ({ topic, read: await projectionOf(env, id).readTopic(topic, actor) })));
  }));
  return answers.flat();
};

const handleTopics = async (request: Request, env: Env, actor: Actor, path: string): Promise<Response> => {
  const body = validateTopics(await request.json().catch(() => undefined));
  if (!body.success) return refuse(400, { kind: "invalid" });
  const { connection, topics } = body.data;
  const valid = Id.is(connection) && topics.every((topic) => {
    const { kind, id } = targetOf(topic);
    return Id.is(id) && (isAnswerKind(kind) || Object.hasOwn(aggregates, kind));
  });
  if (!valid) return refuse(400, { kind: "unknownTopic" });
  if (path === "/read") return Response.json(await readTopics(env, actor, topics));
  if (path === "/subscribe") {
    return Response.json(await readTopics(env, actor, topics, (id, own) => fanoutOf(env, id).subscribe(connection, actor, own)));
  }
  await Promise.all(topics.map((topic) => fanoutOf(env, targetOf(topic).id).unsubscribe(connection, [topic])));
  return new Response(null, { status: 204 });
};

const validateHistory = createValidate<{
  document: string;
  before?: HistoryCursor;
  limit: number & tags.Type<"uint32"> & tags.Minimum<1> & tags.Maximum<100>;
}>();

const handleHistory = async (request: Request, env: Env, actor: Actor): Promise<Response> => {
  const body = validateHistory(await request.json().catch(() => undefined));
  if (!body.success || !Id.is(body.data.document)) return refuse(400, { kind: "invalid" });
  const asked: HistoryRequest = { ...body.data, document: body.data.document as DocumentId };
  const page = await projectionOf(env, asked.document).history(asked, actor);
  return page ? Response.json(page) : refuse(404, { kind: "notFound" });
};

const validatePastBody = createValidate<{ document: string; at: number }>();

const handlePastBody = async (request: Request, env: Env, actor: Actor): Promise<Response> => {
  const body = validatePastBody(await request.json().catch(() => undefined));
  if (!body.success || !Id.is(body.data.document)) return refuse(400, { kind: "invalid" });
  const asked: PastBodyRequest = { ...body.data, document: body.data.document as DocumentId };
  const past = await projectionOf(env, asked.document).pastBody(asked, actor);
  return past ? Response.json(past) : refuse(404, { kind: "notFound" });
};

const handleConnect = async (request: Request, env: Env, session: Session | undefined, params: URLSearchParams): Promise<Response> => {
  if (request.headers.get("Upgrade") !== "websocket") return refuse(426, { kind: "webSocketOnly" });
  const connection = params.get("connection") ?? "";
  if (!Id.is(connection)) return refuse(400, { kind: "invalid" });
  const user = params.get("user");
  // The prototype names no user: a browser sends no headers of the page's choosing as it opens a WebSocket.
  const allowed = user === null ? import.meta.env.DEV : session?.user === user;
  if (!allowed) return refuse(401, { kind: "unauthenticated" });
  return env.REALTIME.getByName(connection).fetch(connectRequest(request, connection, user === null ? undefined : session));
};

const handleSession = (request: Request, env: Env, session: Session | undefined): Response => {
  const logins = [...Login.offered(env), ...(import.meta.env.DEV ? ["development"] : [])];
  if (!session) return Response.json({ user: null, logins });
  return Response.json({ user: { id: session.user, name: session.name }, logins }, { headers: { "Set-Cookie": Session.renew(request) } });
};

const validateLogin = createValidate<{ name: string & tags.MinLength<1> & tags.MaxLength<100> }>();

const handleDevelopmentLogin = async (request: Request, env: Env): Promise<Response> => {
  const body = validateLogin(await request.json().catch(() => undefined));
  if (!body.success) return refuse(400, { kind: "invalid" });
  const { name } = body.data;
  const user = { id: await userIdOf("development", name), name };
  return Response.json({ user }, { headers: { "Set-Cookie": await Session.begin(request, env, user) } });
};

const validateEnd = createValidate<{ sessions: string[] }>();

/** `undefined` for a request that is not about the session itself. */
const handleAccount = async (request: Request, env: Env, route: string, session: Session): Promise<Response | undefined> => {
  const account = userOf(env, session.user);
  switch (route) {
    case "POST /logout":
      await account.end([session.id]);
      return new Response(null, { status: 204, headers: { "Set-Cookie": Session.clear(request) } });
    case "GET /sessions":
      return Response.json((await account.sessions()).map((each) => ({ ...each, current: each.id === session.id })));
    case "POST /sessions/end": {
      const body = validateEnd(await request.json().catch(() => undefined));
      if (!body.success) return refuse(400, { kind: "invalid" });
      await account.end(body.data.sessions);
      return new Response(null, { status: 204 });
    }
  }
};

/**
 * A request without a session is refused with status 401, except where told. `Expected-User` names the user that the
 * page shows, and a cookie of another is as none.
 *
 * - `GET /session` answers `{ user, logins }`: `user` is `null` when nobody is signed in, and `logins` are the ways to
 *   sign in.
 * - `GET /login/google` and `GET /login/github` send the browser to the provider, which sends it back to `GET
 *   /login/callback`. They answer 404 when the server is not registered there.
 * - `POST /login/development` with `{ name }` is for a development build only.
 * - `POST /logout` ends the session.
 * - `GET /sessions` answers the sessions of the user, one of them `current`, and `POST /sessions/end` with `{ sessions
 *   }` ends those.
 * - `POST /command` with `{ target, command }` answers what the command bus decided, a refusal too, with status 200.
 * - `POST /guest` with `{ token }`, or without a token, answers the guest it names and the token to keep, in a
 *   development build only.
 * - `GET /connect?connection=<id>&user=<id>` opens the WebSocket of a connection, which the client names by a new UUID
 *   that it tells no one. It carries each `Push`, and nothing from the client but `ping`. It carries `ended` and closes
 *   when the session ends.
 * - `POST /subscribe` with `{ connection, topics }` answers what each topic is now, as `[{ topic, read }]`, and has the
 *   later changes pushed. `POST /read` answers the same without subscribing.
 * - `POST /unsubscribe` with `{ connection, topics }` ends it.
 * - `POST /history` with a `HistoryRequest` answers the `HistoryPage` of the document, and 404 for one the actor may not
 *   read. `limit` is 100 at most.
 * - `POST /history/body` with a `PastBodyRequest` answers the `PastBody`, and 404 as above.
 * - `GET /streams/<kind>/<id>` answers the state and the facts of a stream, and 404 for one the actor may not read, as
 *   for one that does not exist.
 */
export default {
  fetch: async (request, env) => {
    const url = new URL(request.url);
    const { pathname } = url;
    const route = `${request.method} ${pathname}`;
    if (!fromOwnPage(request, url)) return refuse(403, { kind: "otherOrigin" });

    if (import.meta.env.DEV && route === "POST /login/development") return handleDevelopmentLogin(request, env);
    if (import.meta.env.DEV && route === "POST /guest") {
      const body = validateGuest(await request.json().catch(() => undefined));
      return body.success ? Response.json(await guestOf(body.data.token)) : refuse(400, { kind: "invalid" });
    }

    if (route === "GET /login/callback") return Login.callback(request, env);
    const [, provider] = /^GET \/login\/([^/]+)$/.exec(route) ?? [];
    if (provider !== undefined) return await Login.begin(request, env, provider) ?? refuse(404, { kind: "notFound" });

    const named = await namedActorOf(request);
    const held = named ? undefined : await Session.of(request, env);
    if (route === "GET /session") return handleSession(request, env, held);
    const expected = request.headers.get("Expected-User");
    const session = expected === null || expected === held?.user ? held : undefined;
    if (route === "GET /connect") return handleConnect(request, env, session, url.searchParams);

    const actor = named ?? (session && Actor.user(session.user));
    if (!actor) return refuse(401, { kind: "unauthenticated" });
    const answer = session && await handleAccount(request, env, route, session);
    if (answer) return answer;
    if (route === "POST /command") return handleCommand(request, env, actor);
    if (["POST /subscribe", "POST /unsubscribe", "POST /read"].includes(route)) return handleTopics(request, env, actor, pathname);
    if (route === "POST /history") return handleHistory(request, env, actor);
    if (route === "POST /history/body") return handlePastBody(request, env, actor);
    const [, kind, id] = /^\/streams\/([^/]+)\/([^/]+)$/.exec(pathname) ?? [];
    if (request.method === "GET" && kind !== undefined && id !== undefined) return handleRead({ kind, id }, env, actor);
    return refuse(404, { kind: "notFound" });
  },
} satisfies ExportedHandler<Env>;
