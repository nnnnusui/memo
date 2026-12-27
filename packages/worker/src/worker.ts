import { createValidate } from "typia";

import { aggregates } from "@/core/app/common/aggregates";
import { isAnswerKind, type Topic, type TopicRead } from "@/core/app/common/Topic";
import { Actor } from "@/shared/core/es/Actor";
import type { AnyCommand, Target } from "@/shared/core/es/runtime/Command";
import { Id } from "@/shared/type/struct/Id";

import { aggregateOf, fanoutOf, projectionOf, targetOf, type Env } from "./Env";
import { guestOf } from "./Guest";

export { AggregateDO } from "./AggregateDO";
export { FanoutDO } from "./FanoutDO";
export { ProjectionDO } from "./ProjectionDO";
export { RealtimeDO } from "./RealtimeDO";

/** What the entry itself reads; the aggregate the command is sent to validates the rest. */
type CommandRequest = {
  target: { kind: string; id: string };
  command: { kind: string; payload: unknown; metadata: { id: string } };
};

const validateRequest = createValidate<CommandRequest>();

const validateGuest = createValidate<{ token?: string }>();

/**
 * Who sends `request`, in development only, as nobody is authenticated yet and a production build answers no request:
 * the user the `Development-User` header names, percent-encoded, else the guest whose token the `Guest-Token` header
 * holds, else the user `developer`.
 */
const actorOf = async (request: Request): Promise<Actor | undefined> => {
  if (!import.meta.env.DEV) return undefined;
  const user = request.headers.get("Development-User");
  if (user) return Actor.user(decodeURIComponent(user));
  const token = request.headers.get("Guest-Token");
  return token ? (await guestOf(token)).actor : Actor.user("developer");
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

/** What each of `topics` is now for `actor`, asked of each ID once `before` resolves for it. */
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

const handleConnect = (request: Request, env: Env, connection: string): Response | Promise<Response> => {
  if (request.headers.get("Upgrade") !== "websocket") return refuse(426, { kind: "webSocketOnly" });
  return Id.is(connection) ? env.REALTIME.getByName(connection).fetch(request) : refuse(400, { kind: "invalid" });
};

/**
 * The HTTP entry:
 *
 * - `POST /command` with `{ target, command }` answers what the command bus decided, a refusal too, with status 200.
 * - `POST /guest` with `{ token }`, or without a token, answers the guest it names and the token to keep.
 * - `GET /connect?connection=<id>` opens the WebSocket of a connection, which the client names by a new UUID that it
 *   tells no one. It carries each `Push`, and nothing from the client but `ping`.
 * - `POST /subscribe` with `{ connection, topics }` has the topics pushed to an open connection from now on, and answers
 *   what each is now, as `[{ topic, read }]`. `POST /read` answers the same without subscribing.
 * - `POST /unsubscribe` with `{ connection, topics }` ends it.
 * - `GET /streams/<kind>/<id>` answers the state and the facts of a stream, and 404 for one the actor may not read, as
 *   for one that does not exist.
 */
export default {
  fetch: async (request, env) => {
    const actor = await actorOf(request);
    if (!actor) return refuse(401, { kind: "unauthenticated" });
    const { pathname, searchParams } = new URL(request.url);
    if (request.method === "POST" && pathname === "/command") return handleCommand(request, env, actor);
    if (request.method === "GET" && pathname === "/connect") return handleConnect(request, env, searchParams.get("connection") ?? "");
    if (request.method === "POST" && ["/subscribe", "/unsubscribe", "/read"].includes(pathname)) {
      return handleTopics(request, env, actor, pathname);
    }
    if (request.method === "POST" && pathname === "/guest") {
      const body = validateGuest(await request.json().catch(() => undefined));
      return body.success ? Response.json(await guestOf(body.data.token)) : refuse(400, { kind: "invalid" });
    }
    const [, kind, id] = /^\/streams\/([^/]+)\/([^/]+)$/.exec(pathname) ?? [];
    if (request.method === "GET" && kind !== undefined && id !== undefined) return handleRead({ kind, id }, env, actor);
    return refuse(404, { kind: "notFound" });
  },
} satisfies ExportedHandler<Env>;
