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

import type { LinkEnd } from "@/core/domain/model/Link";
import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import type { CharRef } from "@/core/domain/model/Piece";
import { Placement } from "@/core/domain/editing/Placement";

import { AccessIndex, type AccessAttributes } from "./AccessIndex";
import { Role } from "./Role";
import { ReferentKind } from "@/core/domain/model/Vocabulary";

/** Whether `actor` may send `command` to `target`. */
export type PolicyRequest = AuthorizationRequest;

/** Why a command is forbidden. */
export type PolicyReason
  = | EngineReason<Role>
    | { kind: "spanNotVisible"; chunk: string }
    | { kind: "needsSignIn" }
    | { kind: "notInScope"; id: string; scope: string }
    | { kind: "detailsTaken"; id: string }
    | { kind: "notDetails"; id: string; referent: string }
    | { kind: "systemOnly" };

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

/** How many documents up `writeRole` follows sections, so a malformed cycle cannot hang it. */
const maxDepth = 16;

/**
 * The role that writing in the details of `referent` needs: editor for a memo, whose text is a page of its workspace;
 * for a section, the role of writing the document it belongs to, as its body is a part of that document; annotator
 * for any other referent, whose details describe it.
 */
const detailsRole = (context: Context, referent: string, depth = 0): Role => {
  const node = context.node(referent);
  if (node?.referentKind === ReferentKind.memo) return "editor";
  if (node?.referentKind === ReferentKind.section) {
    return node.parent !== undefined && depth < maxDepth ? writeRole(context, node.parent, depth + 1) : "editor";
  }
  return "annotator";
};

/** The role that writing in `document` needs: that of the details of its referent, or editor when it is not known. */
const writeRole = (context: Context, document: string, depth = 0): Role => {
  const parent = context.node(document)?.parent;
  return parent !== undefined && context.node(parent)?.kind === "referent" ? detailsRole(context, parent, depth) : "editor";
};

/**
 * The role that creating a referent of `kind` under `parent` needs: commenter for a comment, editor for a memo, the
 * role of writing its document for a section, and annotator otherwise.
 */
const createRole = (context: Context, kind: string, parent: string): Role => {
  if (kind === ReferentKind.comment) return "commenter";
  if (kind === ReferentKind.section) return writeRole(context, parent);
  return kind === ReferentKind.memo ? "editor" : "annotator";
};

/** Forbids naming as details a document the index knows already, which belongs to its own referent. */
const freeDetails = (context: Context, details: unknown): PolicyResult | undefined => {
  if (details === undefined) return undefined;
  if (!isString(details)) return malformed;
  return context.node(details) ? forbidden({ kind: "detailsTaken", id: details }) : undefined;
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
  return found?.referentKind === ReferentKind.comment && Actor.same(found.creator, actor);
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
 * | document, text chunk and text commands | annotator, on the details of a referent; editor on those of a memo; on a section's, those of its document |
 * | `document.create` | the role of writing in the details of its parent, which must name it as its details |
 * | `document.addBlock` | also, for text, a text chunk of the document; for an embed, viewer on the referent |
 * | `referent.create` of kind `comment` | commenter on its parent |
 * | `referent.create` of kind `memo` | editor on its parent |
 * | `referent.create` of kind `section` | the role of writing in its parent, a document |
 * | `referent.create` with details, `referent.describe` | a document the index does not know yet |
 * | other commands on a section | the role of writing in its details |
 * | `referent.deriveName` | the system actor only |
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
      if (parentKind !== "referent") return malformed;
      if (context.node(parent)?.details !== context.target.id) {
        return forbidden({ kind: "notDetails", id: context.target.id, referent: parent });
      }
      return context.needs(detailsRole(context, parent), parent);
    }),
    addBlock: Rule.all(
      (context) => context.needs(writeRole(context, context.target.id), context.target.id),
      (context) => {
        const block = context.payload.block;
        if (!isRecord(block)) return malformed;
        if (block.kind === "embed") return isString(block.referent) ? context.needs("viewer", block.referent) : malformed;
        if (!isString(block.chunk)) return malformed;
        return context.node(block.chunk)?.parent === context.target.id
          ? allowed
          : forbidden({ kind: "notInScope", id: block.chunk, scope: context.target.id });
      },
    ),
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
      const { kind } = context.payload;
      if (!isString(kind)) return malformed;
      const parentKind = isRecord(context.payload.parent) ? context.payload.parent.kind : undefined;
      if (kind === ReferentKind.section && parentKind !== "document") return malformed;
      return freeDetails(context, context.payload.details) ?? context.needs(createRole(context, kind, parent), parent);
    }),
    deriveName: () => forbidden({ kind: "systemOnly" }),
    describe: (context) =>
      freeDetails(context, context.payload.details ?? null)
      ?? context.needs(detailsRole(context, context.target.id), context.target.id),
    // A comment becomes a topic of the workspace, which is what creating a topic there needs.
    promote: knownParent((context, parent) =>
      isUnder(context, context.target.id, parent)
        ? context.needs("annotator", parent)
        : forbidden({ kind: "notInScope", id: context.target.id, scope: parent })),
    "*": (context) => {
      const section = context.node(context.target.id)?.referentKind === ReferentKind.section;
      return context.needs(section ? detailsRole(context, context.target.id) : "annotator", context.target.id);
    },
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
