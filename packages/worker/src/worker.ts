import { createValidate } from "typia";

import { aggregates } from "@/core/app/common/aggregates";
import { Actor } from "@/shared/core/es/Actor";
import type { AnyCommand, Target } from "@/shared/core/es/runtime/Command";
import { Id } from "@/shared/type/struct/Id";

import { aggregateOf, projectionOf, type Env } from "./Env";
import { guestOf } from "./Guest";

export { AggregateDO } from "./AggregateDO";
export { ProjectionDO } from "./ProjectionDO";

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

/**
 * The HTTP entry:
 *
 * - `POST /command` with `{ target, command }` answers what the command bus decided, a refusal too, with status 200.
 * - `POST /guest` with `{ token }`, or without a token, answers the guest it names and the token to keep.
 * - `GET /streams/<kind>/<id>` answers the state and the facts of a stream, and 404 for one the actor may not read, as
 *   for one that does not exist.
 */
export default {
  fetch: async (request, env) => {
    const actor = await actorOf(request);
    if (!actor) return refuse(401, { kind: "unauthenticated" });
    const { pathname } = new URL(request.url);
    if (request.method === "POST" && pathname === "/command") return handleCommand(request, env, actor);
    if (request.method === "POST" && pathname === "/guest") {
      const body = validateGuest(await request.json().catch(() => undefined));
      return body.success ? Response.json(await guestOf(body.data.token)) : refuse(400, { kind: "invalid" });
    }
    const [, kind, id] = /^\/streams\/([^/]+)\/([^/]+)$/.exec(pathname) ?? [];
    if (request.method === "GET" && kind !== undefined && id !== undefined) return handleRead({ kind, id }, env, actor);
    return refuse(404, { kind: "notFound" });
  },
} satisfies ExportedHandler<Env>;
