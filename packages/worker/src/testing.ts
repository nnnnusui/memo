import { env } from "cloudflare:workers";
import { vi } from "vitest";

import { Actor } from "@/shared/core/es/Actor";
import { Command, type Target } from "@/shared/core/es/runtime/Command";
import { uuidv7 } from "@/shared/fn/uuidv7";

import { aggregateOf, projectionOf, type Env } from "./Env";

/** The bindings of `cloudflare.config.ts`, as the specs run with them. */
export const bindings = env as unknown as Env;

export const alice = Actor.user("alice");
export const bob = Actor.user("bob");

/** A stub of the Aggregate DO or the Projection DO of `id`, for the helpers of `cloudflare:test`. */
export const stubOf = (kind: keyof Env, id: string) => bindings[kind].getByName(id);

/** */
export const send = (actor: Actor, target: Target, kind: string, payload: unknown, options?: Parameters<typeof Command.create>[2]) =>
  aggregateOf(bindings, target.id).dispatch(target, Command.create(kind, payload, options), actor);

/** */
export const read = (actor: Actor, target: Target) => projectionOf(bindings, target.id).read(target, actor);

/** A new workspace, which alice owns. */
export const newWorkspace = async (): Promise<Target> => {
  const workspace = { kind: "workspace", id: uuidv7() };
  const created = await send(alice, workspace, "create", { id: workspace.id, name: "Learning" });
  if (!created.ok) throw new Error(JSON.stringify(created.error));
  return workspace;
};

/** Waits until `check` passes, for what an alarm sends, which is retried after a second at the soonest. */
export const eventually = (check: () => Promise<void>) => vi.waitFor(check, { timeout: 10_000 });
