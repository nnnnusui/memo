import { Actor } from "@/shared/core/es/Actor";
import { createScopeIndex, type ScopeIndexState, type ScopeNode } from "@/shared/core/authz/ScopeIndex";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import { Details, type DocumentId } from "@/core/domain/id";
import type { LinkEnd } from "@/core/domain/model/Link";
import { type ReferentParent } from "@/core/domain/model/Referent";

import { Role as Roles, type Role } from "./Role";
import { ReferentKind } from "@/core/domain/model/Vocabulary";

/**
 * What the rules read of an ID besides its place in the tree: a referent's kind, and a link's target.
 */
export type AccessAttributes = { referentKind: string; target: LinkEnd };

/** What access control knows of one ID. */
export type AccessNode = ScopeNode<AccessAttributes>;

/** The scope tree of this project and the grants on each scope, as indexed so far. */
export type AccessIndex = ScopeIndexState<Role, AccessAttributes>;

const kindOf = (stream: string): string => stream.slice(0, stream.indexOf(":"));

/** The ID the scope of a link end is: the text chunk a text end was selected in, or the referent it is. */
const scopeOfEnd = (end: LinkEnd): string => (end.kind === "text" ? end.chunk : end.id);

/**
 * Where each ID of this project sits in the scope tree:
 *
 * - A text chunk belongs to its document.
 * - A document belongs to the referent it is the details of, which `Details` finds from its ID.
 * - A referent belongs to its parent: a workspace, or the document a comment annotates or a section belongs to. A comment promoted to a topic
 *   moves to the workspace it is promoted into, so its creator no longer acts as an editor on it.
 * - A link belongs to the scope of its source: the text chunk a text end was selected in, or the referent it starts at.
 *   The scope is recorded when the link is created, and again when its source changes; moving the text later does not
 *   change it, as the tree has one parent per node and a move does not name the links on the text it moves.
 * - Pieces are not in the tree: scopes start at text chunks.
 */
const relations = (event: StoredEvent) => {
  const payload = event.payload as Record<string, unknown>;
  switch (`${kindOf(event.stream)}.${event.kind}`) {
    case "textChunk.created":
      return { parent: payload.document as string };
    case "document.created": {
      const owner = Details.referentOf(payload.id as DocumentId);
      return owner === undefined ? undefined : { parent: owner };
    }
    case "referent.created":
      return {
        parent: (payload.parent as ReferentParent).id,
        referentKind: payload.kind as string,
      };
    case "referent.promoted":
      return { parent: (payload.parent as ReferentParent).id, referentKind: ReferentKind.topic };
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

/**
 * The access index of this project, on the engine's scope index. A comment is its creator's to change: on a comment
 * they created, and on everything below it, such as its details, an actor who holds at least commenter there acts as an
 * editor. A guest is the creator of what they created, by their guest ID, as a user is by their name.
 * @example
 * ```ts
 * AccessIndex.roleOf(index, Actor.user("bob"), chunk); // "editor" when bob is an editor of the text chunk's workspace
 * ```
 */
export const AccessIndex = createScopeIndex<Role, AccessAttributes>({
  roles: Roles,
  read: "viewer",
  owner: "owner",
  relations,
  elevate: (node, actor, role) =>
    node.referentKind === ReferentKind.comment && Actor.same(node.creator, actor) && Roles.includes(role, "commenter")
      ? "editor"
      : undefined,
});
