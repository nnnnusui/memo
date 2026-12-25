import type { Actor } from "../es/Actor";
import type { AnyCommand, Target } from "../es/runtime/Command";
import type { AccessState } from "./Access";
import type { Authority } from "../es/DomainCommand";
import type { AccessLoader, Scopes } from "./Scopes";

/** Whether `actor` may send `command` to `target`. */
export type AuthorizationRequest = { actor: Actor; target: Target; command: AnyCommand };

/** The reasons the engine itself gives. A project adds its own, such as a span that is not visible. */
export type EngineReason<R extends string>
  = | { kind: "needsRole"; role: R; scope: string }
    | { kind: "unknownScope"; id: string }
    | { kind: "noRule"; target: string; command: string }
    | { kind: "malformed" };

/** Allowed with the authority it is allowed by, or forbidden with a reason to show. */
export type Decision<Reason> = { ok: true; authority: Authority } | { ok: false; reason: Reason };

/**
 * What a rule is given: the request, with the payload as a record, and the latest access of any ID to look roles up
 * in. `user` is the actor's ID when they are signed in, and `undefined` for an anonymous actor. A rule sees no
 * aggregate's state: what one decides by its state is passed on to it as `domainDefault`.
 */
export type RuleContext<R extends string, A extends object, Reason> = {
  actor: Actor;
  user: string | undefined;
  target: Target;
  command: AnyCommand;
  /** The command's payload, or an empty record when it is not one. */
  payload: Readonly<Record<string, unknown>>;
  access: (id: string) => Promise<AccessState<R, A> | undefined>;
  roleOf: (scope: string) => Promise<R | undefined>;
  /**
   * Allowed when the actor holds `role` or above on `scope`; passed on to the domain's rule when only a node above or
   * at `scope` delegates it to them.
   */
  needs: (role: R, scope: string) => Promise<Decision<Reason>>;
};

export type Rule<R extends string, A extends object, Reason> =
  (context: RuleContext<R, A, Reason>) => Decision<Reason> | Promise<Decision<Reason>>;

/** The rules by target kind, then by command kind, with `"*"` for every other command of the kind. */
export type Rules<R extends string, A extends object, Reason> =
  Readonly<Record<string, Readonly<Record<string, Rule<R, A, Reason>>>>>;

/** Allowed by a role. */
export const allowed: Decision<never> = { ok: true, authority: "granted" };
/** Allowed as far as the domain's rule allows. */
export const byDomain: Decision<never> = { ok: true, authority: "domainDefault" };
export const forbidden = <Reason>(reason: Reason): Decision<Reason> => ({ ok: false, reason });

/**
 * Runs `rules` in order and gives the first that forbids, or allowed when none does: by the domain's rule when any of
 * them passes the command on to it.
 * @example
 * ```ts
 * const move = all(writesIn("source"), writesIn("target"));
 * ```
 */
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

/**
 * Decides commands by `rules` over the accesses `load` gives: the policy decision point that a command bus asks before
 * it handles a command. It is fail-closed: a target kind without rules is an unknown scope, and a command without a
 * rule or a `"*"` rule of its kind is forbidden. Commands of the system actor are allowed, since a process manager or
 * an effect sends them for a command that was checked. Each access is loaded once per decision.
 * @example
 * ```ts
 * const authorize = createAuthorizer({
 *   scopes,
 *   load: (id) => loadAccess(id),
 *   rules: { textChunk: { "*": ({ target, needs }) => needs("editor", target.id) } },
 * });
 * await authorize({ actor, target, command });
 * ```
 */
export const createAuthorizer = <R extends string, A extends object, Reason = never>(p: {
  scopes: Scopes<R, A>;
  load: AccessLoader<R, A>;
  rules: Rules<R, A, EngineReason<R> | Reason>;
}) => async ({ actor, target, command }: AuthorizationRequest): Promise<Decision<EngineReason<R> | Reason>> => {
  if (actor.kind === "system") return allowed;
  const byCommand = p.rules[target.kind];
  if (!byCommand) return forbidden({ kind: "unknownScope", id: target.id });
  const rule = byCommand[command.kind] ?? byCommand["*"];
  if (!rule) return forbidden({ kind: "noRule", target: target.kind, command: command.kind });

  const loaded = new Map<string, Promise<AccessState<R, A> | undefined>>();
  const load: AccessLoader<R, A> = (id) => {
    const found = loaded.get(id) ?? p.load(id);
    loaded.set(id, found);
    return found;
  };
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
    access: load,
    roleOf: async (scope) => (await p.scopes.standing(load, actor, scope)).role,
    needs: async (role, scope) => {
      const standing = await p.scopes.standing(load, actor, scope);
      if (p.scopes.roles.includes(standing.role, role)) return allowed;
      if (p.scopes.roles.includes(standing.delegated, role)) return byDomain;
      return forbidden({ kind: "needsRole", role, scope });
    },
  });
};
