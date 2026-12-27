import type { Actor } from "@/shared/core/es/Actor";
import type { Target } from "@/shared/core/es/runtime/Command";
import {
  allowed,
  byDomain,
  createAuthorizer,
  forbidden,
  Rule,
  type AuthorizationRequest,
  type Decision,
  type EngineReason,
  type RuleContext,
  type Rules,
} from "@/shared/core/authz/Authorizer";
import { Standing, type AccessLoaders } from "@/shared/core/authz/Standing";

import { Details, DocumentId } from "@/core/domain/id";
import type { LinkEnd } from "@/core/domain/model/Link";
import type { CharRef } from "@/core/domain/model/Piece";
import { ReferentKind } from "@/core/domain/model/Vocabulary";

import { WorkspaceAccess } from "./Access";
import type { AssignmentAttributes } from "./Assignment";
import { Role } from "./Role";

/** Whether `actor` may send `command` to `target`. */
export type PolicyRequest = AuthorizationRequest;

/** Why a command is forbidden. */
export type PolicyReason
  = | EngineReason<Role>
    | { kind: "needsSignIn" }
    | { kind: "notInScope"; id: string; scope: string }
    | { kind: "systemOnly" };

export type PolicyResult = Decision<PolicyReason>;

/** What the policy reads: the latest assignment of each ID, and the latest accesses. */
export type PolicyContext = {
  load: AccessLoaders<Role, AssignmentAttributes>;
};

type Context = RuleContext<Role, AssignmentAttributes, PolicyReason>;
type PolicyRule = Rule<Role, AssignmentAttributes, PolicyReason>;

const malformed = forbidden<PolicyReason>({ kind: "malformed" });
const needsSignIn = forbidden<PolicyReason>({ kind: "needsSignIn" });

const isString = (value: unknown): value is string => typeof value === "string" && value !== "";
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isChar = (value: unknown): value is CharRef =>
  isRecord(value) && isString(value.piece) && typeof value.offset === "number";

/** `value` as a link end, when it has the fields the policy reads. */
const endOf = (value: unknown): LinkEnd | undefined => {
  if (!isRecord(value)) return undefined;
  if (value.kind === "text") {
    return isString(value.chunk) && isChar(value.start) && isChar(value.end) ? value as LinkEnd : undefined;
  }
  return value.kind === "referent" && isString(value.id) ? value as LinkEnd : undefined;
};

/** The ID of the parent a create payload names, such as `{ parent: { kind: "workspace", id } }`. */
const parentOf = (payload: Readonly<Record<string, unknown>>): string | undefined =>
  isRecord(payload.parent) && isString(payload.parent.id) ? payload.parent.id : undefined;

/**
 * Allowed when the actor holds `role` on `id`. In a comment, a commenter on its access is passed on to the domain's rule
 * for what an editor may do, which allows the creator of the comment, a user or a guest.
 */
const needsIn = async (context: Context, role: Role, id: string): Promise<PolicyResult> => {
  const decision = await context.needs(role, id);
  if (decision.ok || role === "owner" || !(await context.assignment(id))?.attributes.inComment) return decision;
  return (await context.needs("commenter", id)).ok ? byDomain : decision;
};

/** The role on `id` for writing in it, which its assignment tells. */
const writesIn = async (context: Context, id: string): Promise<PolicyResult> => {
  const assignment = await context.assignment(id);
  return assignment ? needsIn(context, assignment.attributes.writes, id) : forbidden({ kind: "unknownScope", id });
};

/**
 * Annotator on `id`, a link or the ID of its source; a commenter is passed on to the link's rule, which allows a
 * commenter the links to their own comments.
 */
const linkOn = async (context: Context, id: string): Promise<PolicyResult> => {
  const decision = await context.needs("annotator", id);
  if (decision.ok) return decision;
  return (await context.needs("commenter", id)).ok ? byDomain : decision;
};

/** The ID of a link end: the text chunk a text end names, or the referent it is. */
const idOfEnd = (end: LinkEnd): string => (end.kind === "text" ? end.chunk : end.id);

/** Forbids a create whose parent is not named or has no assignment. */
const knownParent = (next: (context: Context, parent: string) => PolicyResult | Promise<PolicyResult>): PolicyRule => async (context) => {
  const parent = parentOf(context.payload);
  if (!parent) return malformed;
  if (!(await context.assignment(parent))) return forbidden({ kind: "unknownScope", id: parent });
  return next(context, parent);
};

/** The rules for changing an existing link: on the link itself, and on the new source it is given. */
const changeLink: PolicyRule = async (context) => {
  const { target, command, payload } = context;
  if (!(await context.assignment(target.id))) return forbidden({ kind: "unknownScope", id: target.id });
  if (command.kind === "resource") {
    const source = endOf(payload.source);
    if (!source) return malformed;
    return Rule.all<Role, AssignmentAttributes, PolicyReason>(
      (inner) => linkOn(inner, target.id),
      (inner) => linkOn(inner, idOfEnd(source)),
    )(context);
  }
  if (command.kind === "retarget" && !endOf(payload.target)) return malformed;
  return linkOn(context, target.id);
};

/**
 * Forbids a command to every actor but the system, which the authorizer allows before any rule: a name the system
 * derives, a step of a process, or an assignment an effect sends, which no client may take the place of.
 */
const systemOnly = () => forbidden({ kind: "systemOnly" } as const);

/**
 * The roles each command of this project needs, each on the access its ID names. The role that writing needs is the
 * attribute `writes` of the ID: editor in the details of a memo, annotator in those of other referents, and for a
 * section, that of the document it belongs to.
 *
 * | Command | Needs |
 * | --- | --- |
 * | `workspace.create` | any signed-in user, who becomes the owner of its access |
 * | `workspace.rename` | owner |
 * | `access.create` with the actor as owner | a signed-in owner of the workspace; not of an ID the system derives |
 * | other access commands | owner on the access |
 * | `assignment.assign` | owner on the ID and on the access it is given, both of one workspace |
 * | `assignment.create`, `assignment.follow` | the system actor only: the application sends them as effects of events |
 * | document, text chunk and text commands | the role of writing in it |
 * | `document.create` | the role of writing in the referent `Details` finds from its ID, which must be assigned |
 * | `document.addBlock` | also, for an embed, viewer on the referent |
 * | `referent.create` of kind `comment` | commenter on its parent |
 * | `referent.create` of kind `memo` | editor on its parent |
 * | `referent.create` of kind `section` | the role of writing in its parent, a document |
 * | other commands on a section | the role of writing in it |
 * | `referent.deriveName`, and the steps of processes: `textChunk.placeRange`, `textChunk.completeMoveOut`, `referent.deleteAsPartOf` | the system actor only |
 * | `referent.promote` | annotator on the comment and on the workspace it names, which must be the comment's |
 * | other referent commands | annotator |
 * | link commands | annotator on the source as it is created, and then on the link, or commenter, passed on to the link's rule |
 * | `beginMoveOut` | the role on both the source and the target text chunk |
 * | any command of the system actor | none |
 *
 * The role of an actor includes what `everyone` and, for a signed-in user, `signedIn` are granted. A commenter acts as
 * an editor on a comment and its parts, passed on to the rule of the aggregate the command is sent to, which allows its
 * creator, a user or a guest (see `needsIn`). A payload that lacks a field the policy reads is forbidden as malformed.
 */
const rules: Rules<Role, AssignmentAttributes, PolicyReason> = {
  workspace: {
    create: ({ user }) => (user === undefined ? needsSignIn : allowed),
    "*": ({ target, needs }) => needs("owner", target.id),
  },
  access: {
    create: async ({ target, payload, user, assignment, needs }) => {
      if (user === undefined) return needsSignIn;
      if (!isString(payload.workspace) || payload.owner !== user || WorkspaceAccess.is(target.id)) return malformed;
      const { workspace } = payload;
      // Only a workspace is its own; another ID of it would not do as the workspace of an access.
      if ((await assignment(workspace))?.workspace !== workspace) return forbidden({ kind: "unknownScope", id: workspace });
      return needs("owner", workspace);
    },
    "*": ({ target, needsOn }) => needsOn("owner", target.id),
  },
  assignment: {
    assign: Rule.all(
      ({ target, needs }) => needs("owner", target.id),
      ({ payload, needsOn }) => (isString(payload.access) ? needsOn("owner", payload.access) : malformed),
      // An access is its workspace's, so an ID is never decided by the members of another.
      async ({ target, payload, assignment, access }) => {
        const workspace = (await assignment(target.id))?.workspace;
        const given = payload.access as string;
        return workspace !== undefined && (await access(given))?.workspace === workspace
          ? allowed
          : forbidden({ kind: "notInScope", id: given, scope: workspace ?? target.id });
      },
    ),
    "*": systemOnly,
  },
  document: {
    create: (context) => {
      const owner = Details.referentOf(DocumentId.from(context.target.id));
      return owner === undefined ? malformed : writesIn(context, owner);
    },
    addBlock: Rule.all(
      (context) => writesIn(context, context.target.id),
      (context) => {
        const block = context.payload.block;
        if (!isRecord(block)) return malformed;
        if (block.kind === "embed") return isString(block.referent) ? context.needs("viewer", block.referent) : malformed;
        return allowed;
      },
    ),
    "*": (context) => writesIn(context, context.target.id),
  },
  textChunk: {
    create: (context) => (isString(context.payload.document) ? writesIn(context, context.payload.document) : malformed),
    placeRange: systemOnly,
    completeMoveOut: systemOnly,
    beginMoveOut: Rule.all(
      (context) => writesIn(context, context.target.id),
      (context) => (isString(context.payload.target) ? writesIn(context, context.payload.target) : malformed),
    ),
    "*": (context) => writesIn(context, context.target.id),
  },
  referent: {
    create: knownParent((context, parent) => {
      const { kind } = context.payload;
      if (!isString(kind)) return malformed;
      if (kind === ReferentKind.section) return writesIn(context, parent);
      if (kind === ReferentKind.comment) return context.needs("commenter", parent);
      return needsIn(context, kind === ReferentKind.memo ? "editor" : "annotator", parent);
    }),
    deriveName: systemOnly,
    deleteAsPartOf: systemOnly,
    // A comment becomes a topic of its workspace, which is what creating a topic there needs. It keeps its access, so
    // the role is asked on the comment too, whose readers may be others than the workspace's.
    promote: knownParent(async (context, parent) => {
      const { id } = context.target;
      if ((await context.assignment(id))?.workspace !== parent) return forbidden({ kind: "notInScope", id, scope: parent });
      const decision = await context.needs("annotator", id);
      return decision.ok ? context.needs("annotator", parent) : decision;
    }),
    "*": async (context) => {
      const { id } = context.target;
      const section = (await context.assignment(id))?.attributes.referentKind === ReferentKind.section;
      return section ? writesIn(context, id) : needsIn(context, "annotator", id);
    },
  },
  link: {
    create: (context) => {
      const source = endOf(context.payload.source);
      const linkTarget = endOf(context.payload.target);
      if (!source || !linkTarget) return malformed;
      return linkOn(context, idOfEnd(source));
    },
    "*": changeLink,
  },
};

/** Decides whether a command may be sent, by the rules of this project over the latest assignments and accesses. */
export const createPolicy = (context: PolicyContext) =>
  createAuthorizer<Role, AssignmentAttributes, PolicyReason>({ roles: Role, load: context.load, rules });

/**
 * Whether `actor` may read the stream of `target`: the system always, and an actor who holds viewer or above on the
 * access its ID names, or, for the stream of an access, on that access. An assignment is read by the readers of its
 * ID. An ID with no assignment yet is not readable.
 */
export const canRead = async (load: PolicyContext["load"], actor: Actor, target: Target): Promise<boolean> => {
  if (actor.kind === "system") return true;
  const role = target.kind === "access"
    ? Standing.on(Role, await load.access(target.id), actor)
    : await Standing.of(Role, load, actor, target.id);
  return Role.includes(role, "viewer");
};
