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

export type PolicyRequest = AuthorizationRequest;

export type PolicyReason
  = | EngineReason<Role>
    | { kind: "needsSignIn" }
    | { kind: "notInScope"; id: string; scope: string }
    | { kind: "systemOnly" };

export type PolicyResult = Decision<PolicyReason>;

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

const endOf = (value: unknown): LinkEnd | undefined => {
  if (!isRecord(value)) return undefined;
  if (value.kind === "text") {
    return isString(value.chunk) && isChar(value.start) && isChar(value.end) ? value as LinkEnd : undefined;
  }
  return value.kind === "referent" && isString(value.id) ? value as LinkEnd : undefined;
};

const parentOf = (payload: Readonly<Record<string, unknown>>): string | undefined =>
  isRecord(payload.parent) && isString(payload.parent.id) ? payload.parent.id : undefined;

/** In a comment, a commenter is passed on to the domain's rule for what an editor may do. */
const needsIn = async (context: Context, role: Role, id: string): Promise<PolicyResult> => {
  const decision = await context.needs(role, id);
  if (decision.ok || role === "owner" || !(await context.assignment(id))?.attributes.inComment) return decision;
  return (await context.needs("commenter", id)).ok ? byDomain : decision;
};

const writesIn = async (context: Context, id: string): Promise<PolicyResult> => {
  const assignment = await context.assignment(id);
  return assignment ? needsIn(context, assignment.attributes.writes, id) : forbidden({ kind: "unknownScope", id });
};

/** A commenter is passed on to the domain's rule, which allows the links to their own comments. */
const linkOn = async (context: Context, id: string): Promise<PolicyResult> => {
  const decision = await context.needs("annotator", id);
  if (decision.ok) return decision;
  return (await context.needs("commenter", id)).ok ? byDomain : decision;
};

const idOfEnd = (end: LinkEnd): string => (end.kind === "text" ? end.chunk : end.id);

const knownParent = (next: (context: Context, parent: string) => PolicyResult | Promise<PolicyResult>): PolicyRule => async (context) => {
  const parent = parentOf(context.payload);
  if (!parent) return malformed;
  if (!(await context.assignment(parent))) return forbidden({ kind: "unknownScope", id: parent });
  return next(context, parent);
};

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

/** Only a referent that the actor may read is embedded. */
const placeBlock: PolicyRule = Rule.all(
  (context) => writesIn(context, context.target.id),
  (context) => {
    const block = context.payload.block;
    if (!isRecord(block)) return malformed;
    if (block.kind === "embed") return isString(block.referent) ? context.needs("viewer", block.referent) : malformed;
    return allowed;
  },
);

/** What the block holds leaves the document that it was in, so that it takes what writing in it does. */
const moveBlockIn: PolicyRule = Rule.all(placeBlock, (context) => {
  const block = context.payload.block as Readonly<Record<string, unknown>>;
  const held = block.kind === "text" ? block.chunk : block.referent;
  return isString(held) ? writesIn(context, held) : malformed;
});

/** The authorizer allows the system before any rule, so this is what no client may take its place in. */
const systemOnly = () => forbidden({ kind: "systemOnly" } as const);

/** A payload that lacks a field the policy reads is forbidden as malformed. */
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
    addBlock: placeBlock,
    restoreBlock: placeBlock,
    moveBlockIn,
    "*": (context) => writesIn(context, context.target.id),
  },
  textChunk: {
    create: (context) => (isString(context.payload.document) ? writesIn(context, context.payload.document) : malformed),
    placeRange: systemOnly,
    completeMoveOut: systemOnly,
    moveAsPartOf: systemOnly,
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
    restoreAsPartOf: systemOnly,
    moveAsPartOf: systemOnly,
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

export const createPolicy = (context: PolicyContext) =>
  createAuthorizer<Role, AssignmentAttributes, PolicyReason>({ roles: Role, load: context.load, rules });

/**
 * An assignment is read by the readers of its ID, and the answer of `workspacesOf` by its user alone. An ID with no
 * assignment yet is not readable.
 */
export const canRead = async (load: PolicyContext["load"], actor: Actor, target: Target): Promise<boolean> => {
  if (actor.kind === "system") return true;
  if (target.kind === "workspacesOf") return actor.kind === "user" && actor.id === target.id;
  const role = target.kind === "access"
    ? Standing.on(Role, await load.access(target.id), actor)
    : await Standing.of(Role, load, actor, target.id);
  return Role.includes(role, "viewer");
};
