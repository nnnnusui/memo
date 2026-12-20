import { Actor } from "@/shared/core/es/Actor";
import type { Target } from "@/shared/core/es/runtime/Command";
import {
  allowed,
  createAuthorizer,
  forbidden,
  Rule,
  type AuthorizationRequest,
  type Decision,
  type EngineReason,
  type RuleContext,
  type Rules,
} from "@/shared/core/authz/Authorizer";

import type { LinkEnd } from "@/core/domain/link/Link";
import { commentKind, memoKind } from "@/core/domain/referent/Referent";
import type { TextChunkState } from "@/core/domain/textChunk/TextChunk";
import type { CharRef } from "@/core/domain/text/Piece";
import { Placement } from "@/core/domain/text/Placement";

import { AccessIndex, type AccessAttributes } from "./AccessIndex";
import { Role } from "./Role";

/** Whether `actor` may send `command` to `target`. */
export type PolicyRequest = AuthorizationRequest;

/** Why a command is forbidden. */
export type PolicyReason
  = | EngineReason<Role>
    | { kind: "spanNotVisible"; chunk: string }
    | { kind: "needsSignIn" }
    | { kind: "notInScope"; id: string; scope: string };

export type PolicyResult = Decision<PolicyReason>;

/**
 * What the policy reads: the access index, as indexed so far, and the current state of an aggregate, for checking
 * that a text end is visible in the text chunk it names.
 */
export type PolicyContext = {
  index: () => AccessIndex;
  load: (target: Target) => Promise<unknown>;
};

type Context = RuleContext<Role, AccessAttributes, PolicyReason>;
type PolicyRule = Rule<Role, AccessAttributes, PolicyReason>;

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
  return (value.kind === "referent" || value.kind === "document") && isString(value.id) ? value as LinkEnd : undefined;
};

/** The ID of the parent a create payload names, such as `{ parent: { kind: "workspace", id } }`. */
const parentOf = (payload: Readonly<Record<string, unknown>>): string | undefined =>
  isRecord(payload.parent) && isString(payload.parent.id) ? payload.parent.id : undefined;

/**
 * The role that writing in the details of `referent` needs: editor for a memo, whose text is a page of its workspace,
 * annotator for any other referent, whose details describe it.
 */
const detailsRole = ({ node }: Context, referent: string): Role =>
  node(referent)?.referentKind === memoKind ? "editor" : "annotator";

/** The role that writing in `document` needs: that of the details of its referent, or editor when it is not known. */
const writeRole = (context: Context, document: string): Role => {
  const parent = context.node(document)?.parent;
  return parent !== undefined && context.node(parent)?.kind === "referent" ? detailsRole(context, parent) : "editor";
};

/** The role that creating a referent of `kind` needs: commenter for a comment, editor for a memo, annotator otherwise. */
const createRole = (kind: string): Role => {
  if (kind === commentKind) return "commenter";
  return kind === memoKind ? "editor" : "annotator";
};

/** The role on `chunk` for writing in it, which must be known. */
const writesIn = (context: Context, chunk: string): PolicyResult => {
  const document = context.node(chunk)?.parent;
  if (document === undefined) return forbidden({ kind: "unknownScope", id: chunk });
  return context.needs(writeRole(context, document), chunk);
};

/** Whether `id` is a comment that the actor, a user or a guest, created. */
const ownComment = ({ node, actor }: Context, id: string): boolean => {
  const found = node(id);
  return found?.referentKind === commentKind && Actor.same(found.creator, actor);
};

/** The role a link needs: commenter for a link to the user's own comment, annotator otherwise. */
const linkRole = (context: Context, linkTarget: LinkEnd | undefined): Role =>
  linkTarget?.kind === "referent" && ownComment(context, linkTarget.id) ? "commenter" : "annotator";

/** Checks the scope of a link's source: for a text end, that the text chunk it names shows both ends. */
const checkSource = async (context: Context, source: LinkEnd, role: Role): Promise<PolicyResult> => {
  if (source.kind !== "text") return context.needs(role, source.id);
  const roleThere = context.needs(role, source.chunk);
  if (!roleThere.ok) return roleThere;
  const state = await context.load({ kind: "textChunk", id: source.chunk }) as TextChunkState | undefined;
  const shown = state !== undefined
    && Placement.isVisible(state.placement, source.start) && Placement.isVisible(state.placement, source.end);
  return shown ? allowed : forbidden({ kind: "spanNotVisible", chunk: source.chunk });
};

/** Whether `id` is `scope` or below it in the scope tree, as far as the index knows. */
const isUnder = (context: Context, id: string, scope: string): boolean => {
  const seen = new Set<string>();
  for (let current: string | undefined = id; current !== undefined && !seen.has(current); current = context.node(current)?.parent) {
    if (current === scope) return true;
    seen.add(current);
  }
  return false;
};

/** Forbids a create whose parent is not named or not known. */
const knownParent = (next: (context: Context, parent: string) => PolicyResult): PolicyRule => (context) => {
  const parent = parentOf(context.payload);
  if (!parent) return malformed;
  if (!context.node(parent)) return forbidden({ kind: "unknownScope", id: parent });
  return next(context, parent);
};

/** The rules for changing an existing link: only its creator changes it as a commenter; anyone else needs annotator. */
const changeLink: PolicyRule = async (context) => {
  const { target, command, payload } = context;
  const link = context.node(target.id);
  if (!link?.parent) return forbidden({ kind: "unknownScope", id: target.id });
  const mine = Actor.same(link.creator, context.actor);
  const roleFor = (linkTarget: LinkEnd | undefined): Role => (mine ? linkRole(context, linkTarget) : "annotator");
  const current = context.needs(roleFor(link.target), link.parent);
  if (!current.ok) return current;
  if (command.kind === "resource") {
    const source = endOf(payload.source);
    return source ? checkSource(context, source, roleFor(link.target)) : malformed;
  }
  if (command.kind === "retarget") {
    const linkTarget = endOf(payload.target);
    return linkTarget ? context.needs(roleFor(linkTarget), link.parent) : malformed;
  }
  return allowed;
};

/**
 * The roles each command of this project needs:
 *
 * | Command | Needs |
 * | --- | --- |
 * | `workspace.create` | any signed-in user |
 * | `access.open` with the actor as owner | a signed-in user: the creator of the workspace, or an owner of the scope |
 * | `access.grant`, `access.revoke`, `access.grantGroup`, `access.revokeGroup`, `workspace.rename` | owner |
 * | document, text chunk and text commands | annotator, on the details of a referent; editor on those of a memo |
 * | `document.create` | the role of writing in the details of the referent it names as its parent |
 * | `referent.create` of kind `comment` | commenter on its parent |
 * | `referent.create` of kind `memo` | editor on its parent |
 * | `referent.promote` | annotator on the workspace it names, which must hold the comment |
 * | other referent commands, link commands | annotator |
 * | a link to the actor's own comment, created or changed by the link's creator | commenter |
 * | `beginMoveOut` | the role on both the source and the target text chunk |
 * | any command of the system actor | none |
 *
 * The role of an actor includes what `everyone` and, for a signed-in user, `signedIn` are granted. The creator of a
 * comment, a user or a guest, acts as an editor on it and its details (see `AccessIndex`). A payload that lacks a field the policy reads
 * is forbidden as malformed.
 */
const rules: Rules<Role, AccessAttributes, PolicyReason> = {
  workspace: {
    create: ({ user }) => (user === undefined ? needsSignIn : allowed),
    "*": ({ target, needs }) => needs("owner", target.id),
  },
  access: {
    open: ({ target, payload, user, node, needs }) => {
      if (user === undefined) return needsSignIn;
      if (payload.scope !== target.id || payload.owner !== user) return malformed;
      const scope = node(target.id);
      if (!scope) return forbidden({ kind: "unknownScope", id: target.id });
      const createdIt = scope.kind === "workspace" && AccessIndex.isUser(scope.creator, user);
      return createdIt ? allowed : needs("owner", target.id);
    },
    "*": ({ target, needs }) => needs("owner", target.id),
  },
  document: {
    create: knownParent((context, parent) => {
      const parentKind = isRecord(context.payload.parent) ? context.payload.parent.kind : undefined;
      return parentKind === "referent" ? context.needs(detailsRole(context, parent), parent) : malformed;
    }),
    "*": (context) => context.needs(writeRole(context, context.target.id), context.target.id),
  },
  textChunk: {
    create: (context) => {
      const { document } = context.payload;
      if (!isString(document)) return malformed;
      if (!context.node(document)) return forbidden({ kind: "unknownScope", id: document });
      return context.needs(writeRole(context, document), document);
    },
    beginMoveOut: Rule.all(
      (context) => writesIn(context, context.target.id),
      (context) => (isString(context.payload.target) ? writesIn(context, context.payload.target) : malformed),
    ),
    "*": (context) => writesIn(context, context.target.id),
  },
  referent: {
    create: knownParent((context, parent) => {
      if (!isString(context.payload.kind)) return malformed;
      return context.needs(createRole(context.payload.kind), parent);
    }),
    // A comment becomes a topic of the workspace, which is what creating a topic there needs.
    promote: knownParent((context, parent) =>
      isUnder(context, context.target.id, parent)
        ? context.needs("annotator", parent)
        : forbidden({ kind: "notInScope", id: context.target.id, scope: parent })),
    "*": ({ target, needs }) => needs("annotator", target.id),
  },
  link: {
    create: (context) => {
      const source = endOf(context.payload.source);
      const linkTarget = endOf(context.payload.target);
      if (!source || !linkTarget) return malformed;
      return checkSource(context, source, linkRole(context, linkTarget));
    },
    "*": changeLink,
  },
};

/** Decides whether a command may be sent, by the rules of this project over the access index. */
export const createPolicy = (context: PolicyContext) =>
  createAuthorizer<Role, AccessAttributes, PolicyReason>({ scopes: AccessIndex, ...context, rules });

/**
 * Whether `actor` may read the stream of `target`: the system always, and a user who holds viewer or above on its ID.
 * The ID of an access stream is its scope's, so the grants of a scope are read by its viewers. A stream that the index
 * does not know yet is not readable.
 */
export const canRead = (index: AccessIndex, actor: Actor, target: Target): boolean =>
  AccessIndex.canRead(index, actor, target.id);
