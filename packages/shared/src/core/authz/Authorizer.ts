import type { Actor } from "../es/Actor";
import type { AnyCommand, Target } from "../es/runtime/Command";
import type { ScopeIndex, ScopeIndexState, ScopeNode } from "./ScopeIndex";

/** Whether `actor` may send `command` to `target`. */
export type AuthorizationRequest = { actor: Actor; target: Target; command: AnyCommand };

/** The reasons the engine itself gives. A project adds its own, such as a span that is not visible. */
export type EngineReason<R extends string>
  = | { kind: "needsRole"; role: R; scope: string }
    | { kind: "unknownScope"; id: string }
    | { kind: "noRule"; target: string; command: string }
    | { kind: "malformed" };

export type Decision<Reason> = { ok: true } | { ok: false; reason: Reason };

/**
 * What a rule is given: the request, with the payload as a record, and the means to look things up. `user` is the
 * actor's ID when they are signed in, and `undefined` for an anonymous actor.
 */
export type RuleContext<R extends string, A extends object, Reason> = {
  actor: Actor;
  user: string | undefined;
  target: Target;
  command: AnyCommand;
  /** The command's payload, or an empty record when it is not one. */
  payload: Readonly<Record<string, unknown>>;
  index: ScopeIndexState<R, A>;
  node: (id: string) => ScopeNode<A> | undefined;
  roleOf: (scope: string) => R | undefined;
  /** Allowed when the actor holds `role` or above on `scope`. */
  needs: (role: R, scope: string) => Decision<Reason>;
  /** The current state of an aggregate, for a rule that reads it. */
  load: (target: Target) => Promise<unknown>;
};

export type Rule<R extends string, A extends object, Reason> =
  (context: RuleContext<R, A, Reason>) => Decision<Reason> | Promise<Decision<Reason>>;

/** The rules by target kind, then by command kind, with `"*"` for every other command of the kind. */
export type Rules<R extends string, A extends object, Reason> =
  Readonly<Record<string, Readonly<Record<string, Rule<R, A, Reason>>>>>;

export const allowed: Decision<never> = { ok: true };
export const forbidden = <Reason>(reason: Reason): Decision<Reason> => ({ ok: false, reason });

/**
 * Runs `rules` in order and gives the first that forbids, or allowed when none does.
 * @example
 * ```ts
 * const move = all(writesIn("source"), writesIn("target"));
 * ```
 */
const all = <R extends string, A extends object, Reason>(
  ...rules: readonly Rule<R, A, Reason>[]
): Rule<R, A, Reason> => async (context) => {
  for (const rule of rules) {
    const decision = await rule(context);
    if (!decision.ok) return decision;
  }
  return allowed;
};

export const Rule = { all };

/**
 * Decides commands by `rules` over the index of `scopes`: the policy decision point that a command bus asks before it
 * handles a command. It is fail-closed: a target kind without rules is an unknown scope, and a command without a rule
 * or a `"*"` rule of its kind is forbidden. Commands of the system actor are allowed, since a process manager sends
 * them for a command that was checked.
 * @example
 * ```ts
 * const authorize = createAuthorizer({
 *   scopes,
 *   index: () => index,
 *   load,
 *   rules: { textChunk: { "*": ({ target, needs }) => needs("editor", target.id) } },
 * });
 * await authorize({ actor, target, command });
 * ```
 */
export const createAuthorizer = <R extends string, A extends object, Reason = never>(p: {
  scopes: ScopeIndex<R, A>;
  index: () => ScopeIndexState<R, A>;
  load: (target: Target) => Promise<unknown>;
  rules: Rules<R, A, EngineReason<R> | Reason>;
}) => async ({ actor, target, command }: AuthorizationRequest): Promise<Decision<EngineReason<R> | Reason>> => {
  if (actor.kind === "system") return allowed;
  const byCommand = p.rules[target.kind];
  if (!byCommand) return forbidden({ kind: "unknownScope", id: target.id });
  const rule = byCommand[command.kind] ?? byCommand["*"];
  if (!rule) return forbidden({ kind: "noRule", target: target.kind, command: command.kind });

  const index = p.index();
  const user = actor.kind === "user" ? actor.id : undefined;
  const roleOf = (scope: string) => p.scopes.roleOf(index, actor, scope);
  const payload = typeof command.payload === "object" && command.payload !== null
    ? command.payload as Record<string, unknown>
    : {};
  return rule({
    actor,
    user,
    target,
    command,
    payload,
    index,
    node: (id) => p.scopes.node(index, id),
    roleOf,
    needs: (role, scope) => (p.scopes.roles.includes(roleOf(scope), role)
      ? allowed
      : forbidden({ kind: "needsRole", role, scope })),
    load: p.load,
  });
};
