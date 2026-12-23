import type { Actor } from "../es/Actor";
import type { StoredEvent } from "../es/runtime/Event";
import type { AccessEvents, Group } from "./Access";
import type { RoleLadder } from "./RoleLadder";

/**
 * What the index knows of one ID: the kind of its stream, the ID above it in the scope tree, the actor of its first
 * event, and the attributes `A` that the project's relations record, such as a referent's kind.
 */
export type ScopeNode<A extends object> = { kind: string; parent?: string; creator?: Actor } & Partial<A>;

/** What one event tells of its stream's node: a new parent, new attributes, or both. */
export type NodeChange<A extends object> = { parent?: string } & Partial<A>;

/** The scope tree and the grants on each scope, to users and to groups, as indexed so far. */
export type ScopeIndexState<R extends string, A extends object> = {
  nodes: ReadonlyMap<string, ScopeNode<A>>;
  grants: ReadonlyMap<string, Readonly<Record<string, R>>>;
  groups: ReadonlyMap<string, Readonly<Partial<Record<Group, R>>>>;
};

/**
 * How a project builds its scope tree:
 *
 * - `roles`: the role ladder; `read`, the role that lets a user read; and `owner`, the role the access aggregate gives
 *   the user who opens a scope.
 * - `accessKind`: the stream kind of the access aggregate, `"access"` unless given. An access stream is named by its
 *   scope's ID, holds grants, and is not a node of the tree.
 * - `relations`: what an event tells of its stream's node. Events it returns `undefined` for change only the creator,
 *   from the first event of a stream.
 * - `elevate`: raises the role found so far on a node for `actor`, such as for the creator of a comment; the raised role
 *   holds on everything below the node too.
 */
export type ScopeConfig<R extends string, A extends object> = {
  roles: RoleLadder<R>;
  read: R;
  owner: R;
  accessKind?: string;
  relations: (event: StoredEvent) => NodeChange<A> | undefined;
  elevate?: (node: ScopeNode<A>, actor: Actor, role: R | undefined) => R | undefined;
};

/** How many parents a lookup follows before it gives up, so a malformed cycle cannot hang it. */
const maxDepth = 16;

const kindOf = (stream: string): string => stream.slice(0, stream.indexOf(":"));
const idOf = (stream: string): string => stream.slice(stream.indexOf(":") + 1);

/** Whether `actor` is the user `user`, such as the creator of a node. No actor is the user `undefined`. */
export const isUser = (actor: Actor | undefined, user: string | undefined): boolean =>
  user !== undefined && actor?.kind === "user" && actor.id === user;

/**
 * The read model an authorizer decides by, for the scopes of `config`: the scope tree, built from stored events by
 * the project's relations, and the grants of its access streams. Like any read model it is eventually consistent: a
 * grant counts once its event is indexed.
 * @example
 * ```ts
 * const scopes = createScopeIndex({ roles, read: "viewer", relations: (event) => ... });
 * const index = events.reduce(scopes.apply, scopes.empty);
 * scopes.roleOf(index, Actor.user("bob"), "chunk-1"); // the strongest role bob holds on the text chunk or above it
 * ```
 */
export const createScopeIndex = <R extends string, A extends object>(config: ScopeConfig<R, A>) => {
  const accessKind = config.accessKind ?? "access";
  const empty: ScopeIndexState<R, A> = { nodes: new Map(), grants: new Map(), groups: new Map() };

  /** The groups of a scope after `event` of its access stream, or `undefined` when it changes none. */
  const groupsAfter = (current: Readonly<Partial<Record<Group, R>>> | undefined, event: StoredEvent) => {
    if (event.kind === "groupGranted") {
      const { group, role } = event.payload as AccessEvents<R>["groupGranted"];
      return config.roles.is(role) && role !== config.owner ? { ...current, [group]: role } : undefined;
    }
    if (event.kind === "groupRevoked") {
      const { group } = event.payload as AccessEvents<R>["groupRevoked"];
      const { [group]: _revoked, ...rest } = current ?? {};
      return rest;
    }
    return undefined;
  };

  /** The grants of a scope after `event` of its access stream, or `undefined` when it changes none. */
  const grantsAfter = (grants: Readonly<Record<string, R>> | undefined, event: StoredEvent) => {
    if (event.kind === "opened") {
      const { owner } = event.payload as AccessEvents<R>["opened"];
      return owner ? { [owner]: config.owner } as Record<string, R> : undefined;
    }
    if (event.kind === "granted") {
      const { user, role } = event.payload as AccessEvents<R>["granted"];
      return user && config.roles.is(role) ? { ...grants, [user]: role } : undefined;
    }
    if (event.kind === "revoked") {
      const { user } = event.payload as AccessEvents<R>["revoked"];
      if (!user) return undefined;
      const { [user]: _revoked, ...rest } = grants ?? {};
      return rest;
    }
    return undefined;
  };

  /** `index` with `event` taken in. Events that tell the index nothing return `index` itself. */
  const apply = (index: ScopeIndexState<R, A>, event: StoredEvent): ScopeIndexState<R, A> => {
    const id = idOf(event.stream);
    if (kindOf(event.stream) === accessKind) {
      const next = grantsAfter(index.grants.get(id), event);
      if (next) return { ...index, grants: new Map(index.grants).set(id, next) };
      const nextGroups = groupsAfter(index.groups.get(id), event);
      return nextGroups ? { ...index, groups: new Map(index.groups).set(id, nextGroups) } : index;
    }
    const change = config.relations(event);
    const first = event.revision === 1;
    if (!change && !first) return index;
    const node: ScopeNode<A> = index.nodes.get(id) ?? ({ kind: kindOf(event.stream) } as ScopeNode<A>);
    const creator = first && event.metadata.actor ? { creator: event.metadata.actor } : {};
    return { ...index, nodes: new Map(index.nodes).set(id, { ...node, ...creator, ...change }) };
  };

  /** `id` and the IDs above it in the scope tree, nearest first. */
  const ancestry = (index: ScopeIndexState<R, A>, id: string): string[] => {
    const chain: string[] = [];
    for (let current: string | undefined = id; current !== undefined && chain.length < maxDepth;) {
      chain.push(current);
      current = index.nodes.get(current)?.parent;
    }
    return chain;
  };

  /** The role granted to `actor` on one scope: their own grant and their groups' for a user, `everyone`'s otherwise. */
  const grantedOn = (index: ScopeIndexState<R, A>, actor: Actor, scope: string): R | undefined => {
    const groupRoles = index.groups.get(scope);
    const everyone = groupRoles?.everyone;
    if (actor.kind !== "user") return everyone;
    const own = config.roles.stronger(index.grants.get(scope)?.[actor.id], groupRoles?.signedIn);
    return config.roles.stronger(own, everyone);
  };

  /**
   * The role of `actor` on `id`: the strongest one granted to them, to `signedIn` when they are a user, or to
   * `everyone`, on `id` or above it, raised by `elevate` on the way. The system holds no role; it is allowed apart.
   */
  const roleOf = (index: ScopeIndexState<R, A>, actor: Actor, id: string): R | undefined => {
    if (actor.kind === "system") return undefined;
    let role: R | undefined;
    for (const current of ancestry(index, id).reverse()) {
      role = config.roles.stronger(role, grantedOn(index, actor, current));
      const node = index.nodes.get(current);
      if (node && config.elevate) role = config.roles.stronger(role, config.elevate(node, actor, role));
    }
    return role;
  };

  /** Whether `actor` may read `id`: the system always, and anyone who holds the read role or above on it. */
  const canRead = (index: ScopeIndexState<R, A>, actor: Actor, id: string): boolean =>
    actor.kind === "system" || config.roles.includes(roleOf(index, actor, id), config.read);

  return {
    roles: config.roles,
    empty,
    apply,
    roleOf,
    canRead,
    node: (index: ScopeIndexState<R, A>, id: string): ScopeNode<A> | undefined => index.nodes.get(id),
    isUser,
  };
};

export type ScopeIndex<R extends string, A extends object> = ReturnType<typeof createScopeIndex<R, A>>;
