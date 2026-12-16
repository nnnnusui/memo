import type { Actor } from "@/shared/core/es/Actor";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import { Role } from "../access/Role";
import type { DocumentParent } from "../document/Document";
import type { LinkEnd } from "../link/Link";
import { commentKind, type ReferentParent } from "../referent/Referent";

/**
 * What access control knows of one ID:
 *
 * - `kind`: the kind of its stream, such as `"section"`.
 * - `parent`: the ID it belongs to in the scope tree.
 * - `creator`: the actor of its first event.
 * - `referentKind`: for a referent, its kind.
 * - `target`: for a link, its target.
 */
export type AccessNode = {
  kind: string;
  parent?: string;
  creator?: Actor;
  referentKind?: string;
  target?: LinkEnd;
};

/**
 * The read model the policy decides by, built from events: the scope tree and the grants on each scope.
 *
 * - A section belongs to its document.
 * - A document belongs to its parent: a workspace, or the referent its details describe.
 * - A referent belongs to its parent: a workspace, or the document a comment annotates.
 * - A link belongs to the scope of its source: the section a text end names, or the referent or document it starts at.
 *   The scope is recorded when the link is created, and again when its source changes; moving the text later does not
 *   change it.
 * - Pieces are not in the tree: scopes start at sections.
 *
 * Like any read model it is eventually consistent: a grant counts once its event is indexed.
 */
export type AccessIndex = {
  nodes: ReadonlyMap<string, AccessNode>;
  grants: ReadonlyMap<string, Readonly<Record<string, Role>>>;
};

/** How many parents a lookup follows before it gives up, so a malformed cycle cannot hang it. */
const maxDepth = 16;

const kindOf = (stream: string): string => stream.slice(0, stream.indexOf(":"));
const idOf = (stream: string): string => stream.slice(stream.indexOf(":") + 1);

/** The ID the scope of a link end is: the section a text end names, or the referent or document it is. */
const scopeOfEnd = (end: LinkEnd): string => (end.kind === "text" ? end.section : end.id);

/** What `event` tells of its stream's node, or `undefined` when it tells nothing new. */
const nodeChange = (event: StoredEvent): Partial<AccessNode> | undefined => {
  const payload = event.payload as Record<string, unknown>;
  switch (`${kindOf(event.stream)}.${event.kind}`) {
    case "section.created":
      return { parent: payload.document as string };
    case "document.created":
      return { parent: (payload.parent as DocumentParent).id };
    case "referent.created":
      return { parent: (payload.parent as ReferentParent).id, referentKind: payload.kind as string };
    case "link.created":
      return { parent: scopeOfEnd(payload.source as LinkEnd), target: payload.target as LinkEnd };
    case "link.resourced":
      return { parent: scopeOfEnd(payload.source as LinkEnd) };
    case "link.retargeted":
      return { target: payload.target as LinkEnd };
    default:
      return undefined;
  }
};

/** The grants of `scope` after `event`, or `undefined` when it is not an event of an access stream. */
const grantsAfter = (
  grants: Readonly<Record<string, Role>> | undefined,
  event: StoredEvent,
): Readonly<Record<string, Role>> | undefined => {
  if (kindOf(event.stream) !== "access") return undefined;
  const payload = event.payload as { owner?: string; user?: string; role?: Role };
  if (event.kind === "opened" && payload.owner) return { [payload.owner]: "owner" };
  if (event.kind === "granted" && payload.user && payload.role) return { ...grants, [payload.user]: payload.role };
  if (event.kind === "revoked" && payload.user) {
    const { [payload.user]: _revoked, ...rest } = grants ?? {};
    return rest;
  }
  return undefined;
};

/** `index` with `event` taken in. Events that tell access control nothing return `index` itself. */
const apply = (index: AccessIndex, event: StoredEvent): AccessIndex => {
  const id = idOf(event.stream);
  let { nodes, grants } = index;

  // An access stream is named by its scope's ID: it holds grants, and is not a node of the tree.
  const isAccess = kindOf(event.stream) === "access";
  const change = isAccess ? undefined : nodeChange(event);
  const first = !isAccess && event.version === 1;
  if (change || first) {
    const node: AccessNode = nodes.get(id) ?? { kind: kindOf(event.stream) };
    const creator = first && event.metadata.actor ? { creator: event.metadata.actor } : {};
    nodes = new Map(nodes).set(id, { ...node, ...creator, ...change });
  }

  const nextGrants = grantsAfter(grants.get(id), event);
  if (nextGrants) grants = new Map(grants).set(id, nextGrants);

  return nodes === index.nodes && grants === index.grants ? index : { nodes, grants };
};

/** `id` and the IDs above it in the scope tree, nearest first. */
const ancestry = (index: AccessIndex, id: string): string[] => {
  const chain: string[] = [];
  for (let current: string | undefined = id; current !== undefined && chain.length < maxDepth;) {
    chain.push(current);
    current = index.nodes.get(current)?.parent;
  }
  return chain;
};

const isUser = (actor: Actor | undefined, user: string): boolean => actor?.kind === "user" && actor.id === user;

/**
 * The role of `user` on `id`: the strongest one granted on `id` or above it. A comment is its creator's to change: on
 * a comment they created, and on everything below it, such as its details, a user who holds at least commenter there
 * acts as an editor.
 * @example
 *   AccessIndex.roleOf(index, "bob", section); // "editor" when bob is an editor of the section's workspace
 */
const roleOf = (index: AccessIndex, user: string, id: string): Role | undefined => {
  let role: Role | undefined;
  for (const current of ancestry(index, id).reverse()) {
    role = Role.stronger(role, index.grants.get(current)?.[user]);
    const node = index.nodes.get(current);
    const ownComment = node?.referentKind === commentKind && isUser(node.creator, user);
    if (ownComment && Role.includes(role, "commenter")) role = Role.stronger(role, "editor");
  }
  return role;
};

export const AccessIndex = {
  empty: { nodes: new Map(), grants: new Map() } as AccessIndex,
  apply,
  roleOf,
  node: (index: AccessIndex, id: string): AccessNode | undefined => index.nodes.get(id),
  isUser,
};
