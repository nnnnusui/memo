import type { AccessEvents } from "@/shared/core/authz/Access";
import type { AssignmentEvents } from "@/shared/core/authz/Assignment";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";
import { Id } from "@/shared/type/struct/Id";

import { Details, type DocumentId, type WorkspaceId } from "@/core/domain/id";
import type { LinkEnd } from "@/core/domain/model/Link";
import type { ReferentParent } from "@/core/domain/model/Referent";
import { ReferentKind } from "@/core/domain/model/Vocabulary";

import { WorkspaceAccess, type AccessId } from "./Access";
import type { AssignmentAttributes, AssignmentState } from "./Assignment";
import type { Role } from "./Role";

type Events = AssignmentEvents<AssignmentAttributes>;

/** A command to an access or to the assignment of an ID, that a stored event leads to. */
export type AssignmentChange
  = | { target: { kind: "access"; id: string }; kind: "create"; payload: AccessEvents<Role>["created"] }
    | { target: { kind: "assignment"; id: string }; kind: "create"; payload: Events["assigned"] }
    | { target: { kind: "assignment"; id: string }; kind: "follow"; payload: Events["followed"] }
    | { target: { kind: "assignment"; id: string }; kind: "assign"; payload: { access: AccessId; from: AccessId } };

/** What the changes are decided by, read after the event is stored. */
export type AssignmentReader = {
  /** The latest assignment of an ID. */
  assignment: (id: string) => Promise<AssignmentState | undefined>;
  /** The IDs that follow `id` and name `access`. */
  followersOf: (id: string, access: string) => readonly string[];
};

const kindOf = (stream: string): string => stream.slice(0, stream.indexOf(":"));
const idOf = (stream: string): string => stream.slice(stream.indexOf(":") + 1);

/** The ID a link follows by its source: the text chunk a text end was selected in, or the referent it is. */
const idOfEnd = (end: LinkEnd): string => (end.kind === "text" ? end.chunk : end.id);

/** The attributes of a referent of `kind` whose parent has `parent`: a section is written as its document is. */
const ofReferent = (kind: ReferentKind, parent: AssignmentAttributes): AssignmentAttributes => {
  const writes = kind === ReferentKind.memo ? "editor" : kind === ReferentKind.section ? parent.writes : "annotator";
  return { writes, referentKind: kind, ...(kind === ReferentKind.comment || parent.inComment ? { inComment: true } : {}) };
};

/** The attributes of what is a part of the ID it follows: a document of its referent, a text chunk, or a link. */
const ofPart = ({ writes, inComment }: AssignmentAttributes): AssignmentAttributes =>
  ({ writes, ...(inComment ? { inComment } : {}) });

/**
 * The commands to accesses and assignments that a stored event leads to:
 *
 * - A workspace created by a user gets an access of its own, which they own, and names it.
 * - Any other ID is assigned as it is created, by copying the access and the workspace of the ID it follows: a text
 *   chunk its document, a document the referent it is the details of, a referent its parent, and a link the ID of its
 *   source. Pieces have none: a decision is on a text chunk at the least.
 * - A comment promoted to a topic follows the workspace, and a link given another source follows that one. Each keeps
 *   the access it names.
 * - The followers of a reassigned ID that still name the access it had are reassigned with it, each leading to its own
 *   followers; one given another access stops there.
 *
 * Another change may overtake the steps of one, such as an ID assigned as a copy while the one it follows is
 * reassigned, before it is among its followers. So an ID the system assigned is compared with the one it follows again
 * once that is stored, and assigned the access that one names now, which each later change finds.
 * @example
 * ```ts
 * await assignmentChangesOf(textChunkCreated, reader);
 * // [{ target: { kind: "assignment", id: chunk }, kind: "create", payload: { access, follows: document, workspace, attributes } }]
 * ```
 */
export const assignmentChangesOf = async (event: StoredEvent, reader: AssignmentReader): Promise<AssignmentChange[]> => {
  const payload = event.payload as Record<string, unknown>;
  const id = idOf(event.stream);
  const kind = kindOf(event.stream);
  const target = { kind: "assignment", id } as const;

  /** The assignment of a new ID as a copy of that of `followed`; none when that has none, so the ID stays unreadable. */
  const copy = async (
    followed: string | undefined, attributesOf: (followed: AssignmentAttributes) => AssignmentAttributes,
  ): Promise<AssignmentChange[]> => {
    const source = followed === undefined ? undefined : await reader.assignment(followed);
    if (followed === undefined || !source) return [];
    const { access, workspace, attributes } = source;
    return [{ target, kind: "create", payload: { access, follows: Id.from(followed), workspace, attributes: attributesOf(attributes) } }];
  };
  const follow = (follows: string, attributes?: Partial<AssignmentAttributes>): AssignmentChange =>
    ({ target, kind: "follow", payload: { follows: Id.from(follows), ...(attributes ? { attributes } : {}) } });

  /** The access the followed ID names now, for an ID the system assigned `access`, when the two differ. */
  const caughtUp = async (access: AccessId): Promise<AssignmentChange[]> => {
    const follows = (await reader.assignment(id))?.follows;
    const now = follows === undefined ? undefined : (await reader.assignment(follows))?.access;
    return now === undefined || now === access ? [] : [{ target, kind: "assign", payload: { access: now, from: access } }];
  };

  switch (`${kind}.${event.kind}`) {
    case "workspace.created": {
      const creator = event.metadata.actor;
      if (creator?.kind !== "user") return [];
      const access = WorkspaceAccess.of(id as WorkspaceId);
      const workspace = Id.from(id);
      return [
        { target: { kind: "access", id: access }, kind: "create", payload: { workspace, owner: creator.id } },
        { target, kind: "create", payload: { access, workspace, attributes: { writes: "editor" } } },
      ];
    }
    case "textChunk.created":
      return copy(payload.document as string, ofPart);
    case "document.created":
      return copy(Details.referentOf(id as DocumentId), ofPart);
    case "referent.created":
      return copy((payload.parent as ReferentParent).id, (parent) => ofReferent(payload.kind as ReferentKind, parent));
    case "referent.promoted":
      return [follow((payload.parent as ReferentParent).id, { writes: "annotator", referentKind: ReferentKind.topic, inComment: false })];
    case "link.created":
      return copy(idOfEnd(payload.source as LinkEnd), ofPart);
    case "link.resourced":
      return [follow(idOfEnd(payload.source as LinkEnd))];
    case "assignment.assigned":
      return caughtUp(payload.access as AccessId);
    case "assignment.reassigned": {
      const { access, from } = payload as Events["reassigned"];
      const followers = reader.followersOf(id, from).map((follower): AssignmentChange =>
        ({ target: { kind: "assignment", id: follower }, kind: "assign", payload: { access, from } }));
      return event.metadata.actor?.kind === "system" ? [...await caughtUp(access), ...followers] : followers;
    }
    default:
      return [];
  }
};
