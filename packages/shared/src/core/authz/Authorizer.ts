import type { Actor } from "../es/Actor";
import type { AnyCommand, Target } from "../es/runtime/Command";
import type { Authority } from "../es/DomainCommand";
import type { AccessState } from "./Access";
import type { AssignmentState } from "./Assignment";
import type { RoleLadder } from "./RoleLadder";
import { Standing, type AccessLoaders } from "./Standing";

export type AuthorizationRequest = { actor: Actor; target: Target; command: AnyCommand };

/** `scope`: the ID, or the access, that the role is asked on. */
export type EngineReason<R extends string>
  = | { kind: "needsRole"; role: R; scope: string }
    | { kind: "unknownScope"; id: string }
    | { kind: "noRule"; target: string; command: string }
    | { kind: "malformed" };

export type Decision<Reason> = { ok: true; authority: Authority } | { ok: false; reason: Reason };

/** `user` is `undefined` for an anonymous actor. */
export type RuleContext<R extends string, A extends object, Reason> = {
  actor: Actor;
  user: string | undefined;
  target: Target;
  command: AnyCommand;
  payload: Readonly<Record<string, unknown>>;
  assignment: (id: string) => Promise<AssignmentState<A> | undefined>;
  access: (accessId: string) => Promise<AccessState<R> | undefined>;
  roleOf: (id: string) => Promise<R | undefined>;
  needs: (role: R, id: string) => Promise<Decision<Reason>>;
  needsOn: (role: R, accessId: string) => Promise<Decision<Reason>>;
};

export type Rule<R extends string, A extends object, Reason> =
  (context: RuleContext<R, A, Reason>) => Decision<Reason> | Promise<Decision<Reason>>;

/** By target kind, then by command kind, with `"*"` for every other command of the kind. */
export type Rules<R extends string, A extends object, Reason> =
  Readonly<Record<string, Readonly<Record<string, Rule<R, A, Reason>>>>>;

export const allowed: Decision<never> = { ok: true, authority: "granted" };
export const byDomain: Decision<never> = { ok: true, authority: "domainDefault" };
export const forbidden = <Reason>(reason: Reason): Decision<Reason> => ({ ok: false, reason });

/** The first rule that forbids decides; otherwise the domain does, when any rule passes the command on to it. */
const all = <R extends string, A extends object, Reason>(
  ...rules: readonly Rule<R, A, Reason>[]
): Rule<R, A, Reason> => async (context) => {
  let decided: Decision<Reason> = allowed;
  for (const rule of rules) {
    const decision = await rule(context);
    if (!decision.ok) return decision;
    if (decision.authority === "domainDefault") decided = decision;
  }
  return decided;
};

export const Rule = { all };

const once = <T>(load: (id: string) => Promise<T>) => {
  const loaded = new Map<string, Promise<T>>();
  return (id: string): Promise<T> => {
    const found = loaded.get(id) ?? load(id);
    loaded.set(id, found);
    return found;
  };
};

/** Fail-closed: a command without a rule, or a `"*"` rule of its kind, is forbidden. */
export const createAuthorizer = <R extends string, A extends object, Reason = never>(p: {
  roles: RoleLadder<R>;
  load: AccessLoaders<R, A>;
  rules: Rules<R, A, EngineReason<R> | Reason>;
}) => async ({ actor, target, command }: AuthorizationRequest): Promise<Decision<EngineReason<R> | Reason>> => {
  if (actor.kind === "system") return allowed;
  const byCommand = p.rules[target.kind];
  if (!byCommand) return forbidden({ kind: "unknownScope", id: target.id });
  const rule = byCommand[command.kind] ?? byCommand["*"];
  if (!rule) return forbidden({ kind: "noRule", target: target.kind, command: command.kind });

  const load: AccessLoaders<R, A> = { assignment: once(p.load.assignment), access: once(p.load.access) };
  const holds = (held: R | undefined, role: R, scope: string): Decision<EngineReason<R>> =>
    (p.roles.includes(held, role) ? allowed : forbidden({ kind: "needsRole", role, scope }));
  const user = actor.kind === "user" ? actor.id : undefined;
  const payload = typeof command.payload === "object" && command.payload !== null
    ? command.payload as Record<string, unknown>
    : {};
  return rule({
    actor,
    user,
    target,
    command,
    payload,
    ...load,
    roleOf: (id) => Standing.of(p.roles, load, actor, id),
    needs: async (role, id) => holds(await Standing.of(p.roles, load, actor, id), role, id),
    needsOn: async (role, accessId) => holds(Standing.on(p.roles, await load.access(accessId), actor), role, accessId),
  });
};
