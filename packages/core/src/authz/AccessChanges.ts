import type { AccessEvents } from "@/shared/core/authz/Access";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import { Details, type DocumentId } from "@/core/domain/id";
import type { LinkEnd } from "@/core/domain/model/Link";
import type { ReferentParent } from "@/core/domain/model/Referent";
import { ReferentKind } from "@/core/domain/model/Vocabulary";

import type { AccessAttributes } from "./Access";
import type { Role } from "./Role";

type Events = AccessEvents<Role, AccessAttributes>;

/** A command to the access of `scope` that a stored domain event leads to. */
export type AccessChange
  = | { scope: string; kind: "attach"; payload: Events["attached"] }
    | { scope: string; kind: "reparent"; payload: Events["reparented"] }
    | { scope: string; kind: "open"; payload: Events["opened"] };

const kindOf = (stream: string): string => stream.slice(0, stream.indexOf(":"));
const idOf = (stream: string): string => stream.slice(stream.indexOf(":") + 1);

/** The ID the scope of a link end is: the text chunk a text end was selected in, or the referent it is. */
const scopeOfEnd = (end: LinkEnd): string => (end.kind === "text" ? end.chunk : end.id);

/**
 * Where each ID of this project sits in the scope tree, as the access changes its events lead to:
 *
 * - A workspace is a root, opened with the user who created it as its owner.
 * - A text chunk belongs to its document.
 * - A document belongs to the referent it is the details of, which `Details` finds from its ID.
 * - A referent belongs to its parent: a workspace, or the document a comment annotates or a section belongs to, with
 *   its kind. A comment promoted to a topic moves to the workspace it is promoted into.
 * - A link belongs to the scope of its source: the text chunk a text end was selected in, or the referent it starts at,
 *   recorded when the link is created and again when its source changes; moving the text later does not change it, as
 *   the tree has one parent per node and a move does not name the links on the text it moves.
 * - Pieces are not in the tree: scopes start at text chunks.
 * @example
 * ```ts
 * accessChangesOf(textChunkCreated); // [{ scope: chunk, kind: "attach", payload: { scope: chunk, kind: "textChunk", parent: document } }]
 * ```
 */
export const accessChangesOf = (event: StoredEvent): AccessChange[] => {
  const payload = event.payload as Record<string, unknown>;
  const scope = idOf(event.stream);
  const kind = kindOf(event.stream);
  const attach = (parent?: string, attributes?: Partial<AccessAttributes>): AccessChange => ({
    scope,
    kind: "attach",
    payload: { scope, kind, ...(parent === undefined ? {} : { parent }), ...(attributes ? { attributes } : {}) },
  });
  const reparent = (parent: string, attributes?: Partial<AccessAttributes>): AccessChange => ({
    scope, kind: "reparent", payload: { parent, ...(attributes ? { attributes } : {}) },
  });
  switch (`${kind}.${event.kind}`) {
    case "workspace.created": {
      const creator = event.metadata.actor;
      const open: AccessChange[] = creator?.kind === "user"
        ? [{ scope, kind: "open", payload: { scope, owner: creator.id } }]
        : [];
      return [attach(), ...open];
    }
    case "textChunk.created":
      return [attach(payload.document as string)];
    case "document.created":
      return [attach(Details.referentOf(scope as DocumentId))];
    case "referent.created":
      return [attach((payload.parent as ReferentParent).id, { referentKind: payload.kind as string })];
    case "referent.promoted":
      return [reparent((payload.parent as ReferentParent).id, { referentKind: ReferentKind.topic })];
    case "link.created":
      return [attach(scopeOfEnd(payload.source as LinkEnd))];
    case "link.resourced":
      return [reparent(scopeOfEnd(payload.source as LinkEnd))];
    default:
      return [];
  }
};
