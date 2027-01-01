import type { AccessEvents } from "@/shared/core/authz/Access";
import type { AssignmentEvents } from "@/shared/core/authz/Assignment";
import { targetOf } from "@/shared/core/es/runtime/Command";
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

export type AssignmentChange
  = | { target: { kind: "access"; id: string }; kind: "create"; payload: AccessEvents<Role>["created"] }
    | { target: { kind: "assignment"; id: string }; kind: "create"; payload: Events["assigned"] }
    | { target: { kind: "assignment"; id: string }; kind: "follow"; payload: Events["followed"] }
    | { target: { kind: "assignment"; id: string }; kind: "assign"; payload: { access: AccessId; from: AccessId } };

export type AssignmentReader = {
  assignment: (id: string) => Promise<AssignmentState | undefined>;
  followersOf: (id: string, access: string) => readonly string[];
};

const idOfEnd = (end: LinkEnd): string => (end.kind === "text" ? end.chunk : end.id);

const ofReferent = (kind: ReferentKind, parent: AssignmentAttributes): AssignmentAttributes => {
  const writes = kind === ReferentKind.memo ? "editor" : kind === ReferentKind.section ? parent.writes : "annotator";
  return { writes, referentKind: kind, ...(kind === ReferentKind.comment || parent.inComment ? { inComment: true } : {}) };
};

const ofPart = ({ writes, inComment }: AssignmentAttributes): AssignmentAttributes =>
  ({ writes, ...(inComment ? { inComment } : {}) });

/**
 * Another change may overtake the steps of one, such as an ID assigned as a copy while the one it follows is
 * reassigned, before it is among its followers. So an ID the system assigned is compared with the one it follows again
 * once that is stored, and assigned the access that one names now.
 *
 * A follower that was given another access is not reassigned, and neither are its own followers.
 */
export const assignmentChangesOf = async (event: StoredEvent, reader: AssignmentReader): Promise<AssignmentChange[]> => {
  const payload = event.payload as Record<string, unknown>;
  const { kind, id } = targetOf(event.stream);
  const target = { kind: "assignment", id } as const;

  /** None when `followed` has none, so that the ID stays unreadable. */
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

  /** For an ID that the system assigned `access`. */
  const caughtUp = async (access: AccessId): Promise<AssignmentChange[]> => {
    const follows = (await reader.assignment(id))?.follows;
    const now = follows === undefined ? undefined : (await reader.assignment(follows))?.access;
    return now === undefined || now === access ? [] : [{ target, kind: "assign", payload: { access: now, from: access } }];
  };

  /** Gives up the access of the document `from`, but not one of its own, for that of `to`. */
  const moved = async (to: string, from: string): Promise<AssignmentChange[]> => {
    const [own, before, now] = await Promise.all([id, from, to].map((each) => reader.assignment(each)));
    if (!own || !now) return [];
    const attributes = kind === "referent" ? ofReferent(ReferentKind.section, now.attributes) : ofPart(now.attributes);
    const followed = follow(to, { ...attributes, inComment: attributes.inComment === true });
    return own.access === now.access || own.access !== before?.access
      ? [followed]
      : [followed, { target, kind: "assign", payload: { access: now.access, from: own.access } }];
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
    case "textChunk.movedAsPart":
    case "referent.movedAsPart":
      return moved(payload.document as string, payload.from as string);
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
