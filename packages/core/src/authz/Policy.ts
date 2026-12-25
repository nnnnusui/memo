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
import { createScopes, type AccessLoader } from "@/shared/core/authz/Scopes";

import { Details, DocumentId } from "@/core/domain/id";
import type { LinkEnd } from "@/core/domain/model/Link";
import type { CharRef } from "@/core/domain/model/Piece";
import { ReferentKind } from "@/core/domain/model/Vocabulary";

import type { AccessAttributes } from "./Access";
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

/** What the policy reads: the latest access of each ID. */
export type PolicyContext = {
  load: AccessLoader<Role, AccessAttributes>;
};

type Context = RuleContext<Role, AccessAttributes, PolicyReason>;
type PolicyRule = Rule<Role, AccessAttributes, PolicyReason>;

/**
 * The scope tree of this project: a comment delegates to an actor who holds commenter on it the role of an editor, on
 * it and on everything below it, such as its details, as far as the domain's rule allows: its creator, a user or a
 * guest. A comment promoted to a topic delegates nothing.
 */
export const scopes = createScopes<Role, AccessAttributes>({
  roles: Role,
  read: "viewer",
  delegate: (access) =>
    (access.attributes.referentKind === ReferentKind.comment ? { from: "commenter", to: "editor" } : undefined),
});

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

/** How many documents up `writeRole` follows sections, so a malformed cycle cannot hang it. */
const maxDepth = 16;

/**
 * The role that writing in the details of `referent` needs: editor for a memo, whose text is a page of its workspace;
 * for a section, the role of writing the document it belongs to, as its body is a part of that document; annotator
 * for any other referent, whose details describe it.
 */
const detailsRole = async (context: Context, referent: string, depth = 0): Promise<Role> => {
  const access = await context.access(referent);
  const kind = access?.attributes.referentKind;
  if (kind === ReferentKind.memo) return "editor";
  if (kind === ReferentKind.section) {
    return access?.parent !== undefined && depth < maxDepth ? writeRole(context, access.parent, depth + 1) : "editor";
  }
  return "annotator";
};

/** The role that writing in `document` needs: that of the details of its referent, or editor when it is not known. */
const writeRole = async (context: Context, document: string, depth = 0): Promise<Role> => {
  const parent = (await context.access(document))?.parent;
  return parent !== undefined && (await context.access(parent))?.kind === "referent"
    ? detailsRole(context, parent, depth)
    : "editor";
};

/**
 * The role that creating a referent of `kind` under `parent` needs: commenter for a comment, editor for a memo, the
 * role of writing its document for a section, and annotator otherwise.
 */
const createRole = async (context: Context, kind: string, parent: string): Promise<Role> => {
  if (kind === ReferentKind.comment) return "commenter";
  if (kind === ReferentKind.section) return writeRole(context, parent);
  return kind === ReferentKind.memo ? "editor" : "annotator";
};

/** The role on `chunk` for writing in it, which must be known. */
const writesIn = async (context: Context, chunk: string): Promise<PolicyResult> => {
  const document = (await context.access(chunk))?.parent;
  if (document === undefined) return forbidden({ kind: "unknownScope", id: chunk });
  return context.needs(await writeRole(context, document), chunk);
};

/**
 * Annotator on `scope`, the scope of a link's source; a commenter is passed on to the link's rule, which allows a
 * commenter the links to their own comments.
 */
const linkOn = async (context: Context, scope: string): Promise<PolicyResult> => {
  const decision = await context.needs("annotator", scope);
  if (decision.ok) return decision;
  return (await context.needs("commenter", scope)).ok ? byDomain : decision;
};

/** The scope of a link end: the text chunk a text end names, or the referent it is. */
const scopeOfEnd = (end: LinkEnd): string => (end.kind === "text" ? end.chunk : end.id);

/** Whether `id` is `scope` or below it in the scope tree. */
const isUnder = async (context: Context, id: string, scope: string): Promise<boolean> => {
  const seen = new Set<string>();
  for (let current: string | undefined = id; current !== undefined && !seen.has(current); current = (await context.access(current))?.parent) {
    if (current === scope) return true;
    seen.add(current);
  }
  return false;
};

/** Forbids a create whose parent is not named or has no access. */
const knownParent = (next: (context: Context, parent: string) => Promise<PolicyResult>): PolicyRule => async (context) => {
  const parent = parentOf(context.payload);
  if (!parent) return malformed;
  if (!(await context.access(parent))) return forbidden({ kind: "unknownScope", id: parent });
  return next(context, parent);
};

/** The rules for changing an existing link: on the scope of its source, and on the new source it is given. */
const changeLink: PolicyRule = async (context) => {
  const { target, command, payload } = context;
  const link = await context.access(target.id);
  if (!link?.parent) return forbidden({ kind: "unknownScope", id: target.id });
  if (command.kind === "resource") {
    const source = endOf(payload.source);
    if (!source) return malformed;
    return Rule.all<Role, AccessAttributes, PolicyReason>(
      (inner) => linkOn(inner, link.parent!),
      (inner) => linkOn(inner, scopeOfEnd(source)),
    )(context);
  }
  if (command.kind === "retarget" && !endOf(payload.target)) return malformed;
  return linkOn(context, link.parent);
};

/**
 * The roles each command of this project needs:
 *
 * | Command | Needs |
 * | --- | --- |
 * | `workspace.create` | any signed-in user, who becomes the owner of its access |
 * | `access.open` with the actor as owner | a signed-in owner of the scope |
 * | `access.attach`, `access.reparent` | the system actor only: the application sends them as effects of domain events |
 * | `access.grant`, `access.revoke`, `access.grantGroup`, `access.revokeGroup`, `workspace.rename` | owner |
 * | document, text chunk and text commands | annotator, on the details of a referent; editor on those of a memo; on a section's, those of its document |
 * | `document.create` | the role of writing in the details of the referent `Details` finds from its ID, which must have access |
 * | `document.addBlock` | also, for an embed, viewer on the referent |
 * | `referent.create` of kind `comment` | commenter on its parent |
 * | `referent.create` of kind `memo` | editor on its parent |
 * | `referent.create` of kind `section` | the role of writing in its parent, a document |
 * | other commands on a section | the role of writing in its details |
 * | `referent.deriveName`, and the steps of processes: `textChunk.placeRange`, `textChunk.completeMoveOut`, `referent.deleteAsPartOf` | the system actor only |
 * | `referent.promote` | annotator on the workspace it names, which must hold the comment |
 * | other referent commands | annotator |
 * | link commands | annotator on the scope of the source, or commenter, passed on to the link's rule |
 * | `beginMoveOut` | the role on both the source and the target text chunk |
 * | any command of the system actor | none |
 *
 * The role of an actor includes what `everyone` and, for a signed-in user, `signedIn` are granted. A commenter on a
 * comment acts as an editor on it and its details, passed on to the rule of the aggregate the command is sent to,
 * which allows its creator, a user or a guest (see `scopes`). A payload that lacks a field the policy reads is
 * forbidden as malformed.
 */
/**
 * Forbids a command to every actor but the system, which the authorizer allows before any rule: a name the system
 * derives, a step of a process, or an access an effect sends, which no client may take the place of.
 */
const systemOnly = () => forbidden({ kind: "systemOnly" } as const);

const rules: Rules<Role, AccessAttributes, PolicyReason> = {
  workspace: {
    create: ({ user }) => (user === undefined ? needsSignIn : allowed),
    "*": ({ target, needs }) => needs("owner", target.id),
  },
  access: {
    open: async ({ target, payload, user, access, needs }) => {
      if (user === undefined) return needsSignIn;
      if (payload.scope !== target.id || payload.owner !== user) return malformed;
      if (!(await access(target.id))) return forbidden({ kind: "unknownScope", id: target.id });
      return needs("owner", target.id);
    },
    attach: systemOnly,
    reparent: systemOnly,
    "*": ({ target, needs }) => needs("owner", target.id),
  },
  document: {
    create: async (context) => {
      const owner = Details.referentOf(DocumentId.from(context.target.id));
      if (owner === undefined) return malformed;
      if (!(await context.access(owner))) return forbidden({ kind: "unknownScope", id: owner });
      return context.needs(await detailsRole(context, owner), owner);
    },
    addBlock: Rule.all(
      async (context) => context.needs(await writeRole(context, context.target.id), context.target.id),
      (context) => {
        const block = context.payload.block;
        if (!isRecord(block)) return malformed;
        if (block.kind === "embed") return isString(block.referent) ? context.needs("viewer", block.referent) : malformed;
        return allowed;
      },
    ),
    "*": async (context) => context.needs(await writeRole(context, context.target.id), context.target.id),
  },
  textChunk: {
    create: async (context) => {
      const { document } = context.payload;
      if (!isString(document)) return malformed;
      if (!(await context.access(document))) return forbidden({ kind: "unknownScope", id: document });
      return context.needs(await writeRole(context, document), document);
    },
    placeRange: systemOnly,
    completeMoveOut: systemOnly,
    beginMoveOut: Rule.all(
      (context) => writesIn(context, context.target.id),
      (context) => (isString(context.payload.target) ? writesIn(context, context.payload.target) : malformed),
    ),
    "*": (context) => writesIn(context, context.target.id),
  },
  referent: {
    create: knownParent(async (context, parent) => {
      const { kind } = context.payload;
      if (!isString(kind)) return malformed;
      return context.needs(await createRole(context, kind, parent), parent);
    }),
    deriveName: systemOnly,
    deleteAsPartOf: systemOnly,
    // A comment becomes a topic of the workspace, which is what creating a topic there needs.
    promote: knownParent(async (context, parent) =>
      (await isUnder(context, context.target.id, parent))
        ? context.needs("annotator", parent)
        : forbidden({ kind: "notInScope", id: context.target.id, scope: parent })),
    "*": async (context) => {
      const section = (await context.access(context.target.id))?.attributes.referentKind === ReferentKind.section;
      return context.needs(section ? await detailsRole(context, context.target.id) : "annotator", context.target.id);
    },
  },
  link: {
    create: (context) => {
      const source = endOf(context.payload.source);
      const linkTarget = endOf(context.payload.target);
      if (!source || !linkTarget) return malformed;
      return linkOn(context, scopeOfEnd(source));
    },
    "*": changeLink,
  },
};

/** Decides whether a command may be sent, by the rules of this project over the latest accesses. */
export const createPolicy = (context: PolicyContext) =>
  createAuthorizer<Role, AccessAttributes, PolicyReason>({ scopes, load: context.load, rules });

/**
 * Whether `actor` may read the stream of `target`: the system always, and a user who holds viewer or above on its ID.
 * The ID of an access stream is its scope's, so the access of a scope is read by its viewers. An ID with no access yet
 * is not readable.
 */
export const canRead = (load: AccessLoader<Role, AccessAttributes>, actor: Actor, target: Target): Promise<boolean> =>
  scopes.canRead(load, actor, target.id);
