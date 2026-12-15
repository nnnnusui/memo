import type { Actor } from "@/shared/core/es/Actor";
import type { AnyCommand, Target } from "@/shared/core/es/runtime/Command";

import type { LinkEnd } from "../link/Link";
import { AccessIndex } from "../readModel/AccessIndex";
import { commentKind } from "../referent/Referent";
import type { SectionState } from "../section/Section";
import type { CharRef } from "../text/Piece";
import { Placement } from "../text/Placement";
import { Role } from "./Role";

/** Whether `actor` may send `command` to `target`. */
export type PolicyRequest = { actor: Actor; target: Target; command: AnyCommand };

/** Why a command is forbidden. */
export type PolicyReason
  = | { kind: "needsRole"; role: Role; scope: string }
    | { kind: "spanNotVisible"; section: string }
    | { kind: "unknownScope"; id: string }
    | { kind: "malformed" };

export type PolicyResult = { ok: true } | { ok: false; reason: PolicyReason };

/**
 * What the policy reads: the access index, as indexed so far, and the current state of an aggregate, for checking
 * that a text end is visible in the section it names.
 */
export type PolicyContext = {
  index: () => AccessIndex;
  load: (target: Target) => Promise<unknown>;
};

const allowed: PolicyResult = { ok: true };
const forbidden = (reason: PolicyReason): PolicyResult => ({ ok: false, reason });
const malformed = forbidden({ kind: "malformed" });

const isString = (value: unknown): value is string => typeof value === "string" && value !== "";
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isChar = (value: unknown): value is CharRef =>
  isRecord(value) && isString(value.piece) && typeof value.offset === "number";

/** `value` as a link end, when it has the fields the policy reads. */
const endOf = (value: unknown): LinkEnd | undefined => {
  if (!isRecord(value)) return undefined;
  if (value.kind === "text") {
    return isString(value.section) && isChar(value.start) && isChar(value.end) ? value as LinkEnd : undefined;
  }
  return (value.kind === "referent" || value.kind === "document") && isString(value.id) ? value as LinkEnd : undefined;
};

/** The ID of the parent a create payload names, such as `{ parent: { kind: "workspace", id } }`. */
const parentOf = (payload: Record<string, unknown>): string | undefined =>
  isRecord(payload.parent) && isString(payload.parent.id) ? payload.parent.id : undefined;

/**
 * Decides whether a command may be sent, by the role its actor holds on the command's scope. The roles each command
 * needs:
 *
 * | Command | Needs |
 * | --- | --- |
 * | `workspace.create` | any user |
 * | `access.open` with the actor as owner | the creator of the workspace, or an owner of the scope |
 * | `access.grant`, `access.revoke`, `workspace.rename` | owner |
 * | document, section and text commands | editor; annotator for the details of a referent |
 * | `referent.create` of kind `comment` | commenter on its parent |
 * | other referent commands, link commands | annotator |
 * | a link to the actor's own comment, created or changed by the link's creator | commenter |
 * | `beginMoveOut` | the role on both the source and the target section |
 * | any command of the system actor | none |
 *
 * The creator of a comment acts as an editor on it and its details (see `AccessIndex.roleOf`). A payload that lacks a
 * field the policy reads is forbidden as malformed.
 */
export const createPolicy = (context: PolicyContext) => {
  const authorize = async ({ actor, target, command }: PolicyRequest): Promise<PolicyResult> => {
    if (actor.kind === "system") return allowed;
    const user = actor.id;
    const index = context.index();
    const payload: Record<string, unknown> = isRecord(command.payload) ? command.payload : {};

    const needs = (role: Role, scope: string): PolicyResult =>
      Role.includes(AccessIndex.roleOf(index, user, scope), role) ? allowed : forbidden({ kind: "needsRole", role, scope });

    /** The role that writing in `document` needs: annotator for the details of a referent, editor otherwise. */
    const writeRole = (document: string): Role => {
      const parent = AccessIndex.node(index, document)?.parent;
      return parent !== undefined && AccessIndex.node(index, parent)?.kind === "referent" ? "annotator" : "editor";
    };

    /** The role on `section` for writing in it, which must be known. */
    const writesIn = (section: string): PolicyResult => {
      const document = AccessIndex.node(index, section)?.parent;
      if (document === undefined) return forbidden({ kind: "unknownScope", id: section });
      return needs(writeRole(document), section);
    };

    /** Whether `id` is a comment that `user` created. */
    const ownComment = (id: string): boolean => {
      const node = AccessIndex.node(index, id);
      return node?.referentKind === commentKind && AccessIndex.isUser(node.creator, user);
    };

    /** Checks the scope of a link's source: for a text end, that the section it names shows both ends. */
    const checkSource = async (source: LinkEnd, role: Role): Promise<PolicyResult> => {
      if (source.kind !== "text") return needs(role, source.id);
      const roleThere = needs(role, source.section);
      if (!roleThere.ok) return roleThere;
      const state = await context.load({ kind: "section", id: source.section }) as SectionState | undefined;
      const shown = state !== undefined
        && Placement.isVisible(state.placement, source.start) && Placement.isVisible(state.placement, source.end);
      return shown ? allowed : forbidden({ kind: "spanNotVisible", section: source.section });
    };

    /** The role a link needs: commenter for a link to the actor's own comment, annotator otherwise. */
    const linkRole = (linkTarget: LinkEnd | undefined): Role =>
      linkTarget?.kind === "referent" && ownComment(linkTarget.id) ? "commenter" : "annotator";

    switch (target.kind) {
      case "workspace":
        return command.kind === "create" ? allowed : needs("owner", target.id);

      case "access": {
        if (command.kind !== "open") return needs("owner", target.id);
        if (payload.scope !== target.id || payload.owner !== user) return malformed;
        const scope = AccessIndex.node(index, target.id);
        if (!scope) return forbidden({ kind: "unknownScope", id: target.id });
        const createdIt = scope.kind === "workspace" && AccessIndex.isUser(scope.creator, user);
        return createdIt ? allowed : needs("owner", target.id);
      }

      case "document": {
        if (command.kind !== "create") return needs(writeRole(target.id), target.id);
        const parent = parentOf(payload);
        if (!parent) return malformed;
        if (!AccessIndex.node(index, parent)) return forbidden({ kind: "unknownScope", id: parent });
        const parentKind = isRecord(payload.parent) ? payload.parent.kind : undefined;
        return needs(parentKind === "referent" ? "annotator" : "editor", parent);
      }

      case "section": {
        if (command.kind === "create") {
          if (!isString(payload.document)) return malformed;
          if (!AccessIndex.node(index, payload.document)) return forbidden({ kind: "unknownScope", id: payload.document });
          return needs(writeRole(payload.document), payload.document);
        }
        const here = writesIn(target.id);
        if (!here.ok || command.kind !== "beginMoveOut") return here;
        return isString(payload.target) ? writesIn(payload.target) : malformed;
      }

      case "referent": {
        if (command.kind !== "create") return needs("annotator", target.id);
        const parent = parentOf(payload);
        if (!parent || !isString(payload.kind)) return malformed;
        if (!AccessIndex.node(index, parent)) return forbidden({ kind: "unknownScope", id: parent });
        return needs(payload.kind === commentKind ? "commenter" : "annotator", parent);
      }

      case "link": {
        if (command.kind === "create") {
          const source = endOf(payload.source);
          const linkTarget = endOf(payload.target);
          if (!source || !linkTarget) return malformed;
          return checkSource(source, linkRole(linkTarget));
        }
        const link = AccessIndex.node(index, target.id);
        if (!link?.parent) return forbidden({ kind: "unknownScope", id: target.id });
        // Only the link's creator changes it as a commenter; anyone else needs annotator.
        const mine = AccessIndex.isUser(link.creator, user);
        const roleFor = (linkTarget: LinkEnd | undefined): Role => (mine ? linkRole(linkTarget) : "annotator");
        const current = needs(roleFor(link.target), link.parent);
        if (!current.ok) return current;
        if (command.kind === "resource") {
          const source = endOf(payload.source);
          return source ? checkSource(source, roleFor(link.target)) : malformed;
        }
        if (command.kind === "retarget") {
          const linkTarget = endOf(payload.target);
          return linkTarget ? needs(roleFor(linkTarget), link.parent) : malformed;
        }
        return allowed;
      }

      default:
        return forbidden({ kind: "unknownScope", id: target.id });
    }
  };
  return authorize;
};

/**
 * Whether `actor` may read the stream of `target`: the system always, and a user who holds viewer or above on its ID.
 * The ID of an access stream is its scope's, so the grants of a scope are read by its viewers. A stream that the index
 * does not know yet is not readable.
 */
export const canRead = (index: AccessIndex, actor: Actor, target: Target): boolean =>
  actor.kind === "system" || Role.includes(AccessIndex.roleOf(index, actor.id, target.id), "viewer");
