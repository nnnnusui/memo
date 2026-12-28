import { env, exports } from "cloudflare:workers";
import { vi } from "vitest";

import { Actor } from "@/shared/core/es/Actor";
import { Command, type Target } from "@/shared/core/es/runtime/Command";
import { uuidv7 } from "@/shared/fn/uuidv7";

import { aggregateOf, projectionOf, type DurableObjects, type Env } from "./Env";

/** The bindings of `cloudflare.config.ts`, as the specs run with them. */
export const bindings = env as unknown as Env;

export const alice = Actor.user("alice");
export const bob = Actor.user("bob");

/** A stub of the Aggregate DO or the Projection DO of `id`, for the helpers of `cloudflare:test`. */
export const stubOf = (kind: keyof DurableObjects, id: string) => bindings[kind].getByName(id);

/** */
export const send = (actor: Actor, target: Target, kind: string, payload: unknown, options?: Parameters<typeof Command.create>[2]) =>
  aggregateOf(bindings, target.id).dispatch(target, Command.create(kind, payload, options), actor);

/** */
export const read = (actor: Actor, target: Target) => projectionOf(bindings, target.id).read(target, actor);

type Entry = { default: { fetch: (url: string, init?: RequestInit) => Promise<Response> } };

/** A request to the entry of the Worker, which answers a redirect as it is. */
export const request = (path: string, init?: RequestInit) =>
  (exports as unknown as Entry).default.fetch(`http://memo.test${path}`, { redirect: "manual", ...init });

/** The cookies that `response` sets, as a browser sends them back. */
export const cookiesOf = (response: Response): string =>
  response.headers.getSetCookie().map((cookie) => cookie.split(";")[0]!).join("; ");

/** A browser signed in as the user of development `name`, on a session of its own. */
export const signIn = async (name: string, browser = "Test") => {
  const response = await request("/login/development", { method: "POST", headers: { "User-Agent": browser }, body: JSON.stringify({ name }) });
  const { user } = await response.json() as { user: { id: string; name: string } };
  const cookie = cookiesOf(response);
  return {
    user, cookie,
    request: (path: string, init?: RequestInit) => request(path, { ...init, headers: { Cookie: cookie, ...init?.headers } }),
    post: (path: string, body: unknown, headers: Record<string, string> = {}) =>
      request(path, { method: "POST", headers: { Cookie: cookie, ...headers }, body: JSON.stringify(body) }),
  };
};

/** A new workspace, which alice owns. */
export const newWorkspace = async (): Promise<Target> => {
  const workspace = { kind: "workspace", id: uuidv7() };
  const created = await send(alice, workspace, "create", { id: workspace.id, name: "Learning" });
  if (!created.ok) throw new Error(JSON.stringify(created.error));
  return workspace;
};

/** Waits until `check` passes, for what an alarm sends, which is retried after a second at the soonest. */
export const eventually = (check: () => Promise<void>) => vi.waitFor(check, { timeout: 10_000 });
