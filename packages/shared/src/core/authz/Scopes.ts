import type { Actor } from "../es/Actor";
import type { AccessState } from "./Access";
import type { RoleLadder } from "./RoleLadder";

/** Loads the latest access of an ID, or `undefined` when the ID has none. */
export type AccessLoader<R extends string, A extends object> = (id: string) => Promise<AccessState<R, A> | undefined>;

/**
 * Where an actor stands on an ID: `role`, the strongest one granted to them on it or above it, and `delegated`, the
 * role they hold only as far as the domain's rule allows, from a node that delegates to them.
 */
export type Standing<R extends string> = { role?: R; delegated?: R };

/**
 * How a project reads its scope tree:
 *
 * - `roles`: the role ladder, and `read`, the role that lets an actor read.
 * - `delegate`: what a node passes on to the domain's rule: an actor who holds `from` on it acts as `to` on it and
 *   below it, as far as the aggregate a command is sent to allows, such as the creator of a comment.
 */
export type ScopeConfig<R extends string, A extends object> = {
  roles: RoleLadder<R>;
  read: R;
  delegate?: (access: AccessState<R, A>) => { from: R; to: R } | undefined;
};

/** How many parents a lookup follows before it gives up, so a malformed cycle cannot hang it. */
const maxDepth = 16;

/**
 * The roles of actors in a scope tree held by access aggregates, one per ID, each naming its parent. Every lookup
 * loads the accesses it follows at their latest, so it reads no index of the whole tree.
 * @example
 * ```ts
 * const scopes = createScopes({ roles, read: "viewer" });
 * await scopes.standing(load, Actor.user("bob"), "chunk-1"); // { role: "editor" } when bob edits its workspace
 * ```
 */
export const createScopes = <R extends string, A extends object>(config: ScopeConfig<R, A>) => {
  /** The access of `id` and of the IDs above it, nearest first, up to the first that has none. */
  const chain = async (load: AccessLoader<R, A>, id: string): Promise<AccessState<R, A>[]> => {
    const found: AccessState<R, A>[] = [];
    for (let current: string | undefined = id; current !== undefined && found.length < maxDepth;) {
      const access = await load(current);
      if (!access) break;
      found.push(access);
      current = access.parent;
    }
    return found;
  };

  /** `role` when it is on the ladder, as a stored grant may name a role the project no longer has. */
  const known = (role: unknown): R | undefined => (config.roles.is(role) ? role : undefined);

  /** The role granted to `actor` on one access: their own grant and their groups' for a user, `everyone`'s otherwise. */
  const grantedOn = (access: AccessState<R, A>, actor: Actor): R | undefined => {
    const everyone = known(access.groups.everyone);
    if (actor.kind !== "user") return everyone;
    const own = config.roles.stronger(known(access.grants[actor.id]), known(access.groups.signedIn));
    return config.roles.stronger(own, everyone);
  };

  /**
   * Where `actor` stands on `id`, from the top of its chain down: the strongest role granted to them, to `signedIn`
   * when they are a user, or to `everyone`, and the role a node delegates to them. The system holds no role; it is
   * allowed apart. An ID with no access gives nothing.
   */
  const standing = async (load: AccessLoader<R, A>, actor: Actor, id: string): Promise<Standing<R>> => {
    if (actor.kind === "system") return {};
    let role: R | undefined;
    let delegated: R | undefined;
    for (const access of (await chain(load, id)).reverse()) {
      role = config.roles.stronger(role, grantedOn(access, actor));
      const delegation = config.delegate?.(access);
      if (delegation && config.roles.includes(role, delegation.from)) {
        delegated = config.roles.stronger(delegated, delegation.to);
      }
    }
    return { ...(role === undefined ? {} : { role }), ...(delegated === undefined ? {} : { delegated }) };
  };

  /** Whether `actor` may read `id`: the system always, and anyone granted the read role or above on it. */
  const canRead = async (load: AccessLoader<R, A>, actor: Actor, id: string): Promise<boolean> =>
    actor.kind === "system" || config.roles.includes((await standing(load, actor, id)).role, config.read);

  return { roles: config.roles, chain, standing, canRead };
};

export type Scopes<R extends string, A extends object> = ReturnType<typeof createScopes<R, A>>;
