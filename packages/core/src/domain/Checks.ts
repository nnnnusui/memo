import { Actor } from "@/shared/core/es/Actor";
import type { CheckRequest, CheckResult, Loaded } from "@/shared/core/es/runtime/Aggregate";
import type { Target } from "@/shared/core/es/runtime/Command";

import { Details, type DocumentId } from "./id";
import { Placement } from "./editing/Placement";
import type { TextChunkState } from "./editing/TextChunk";
import type { LinkEnd, LinkState } from "./model/Link";
import type { ReferentParent, ReferentState } from "./model/Referent";
import { ReferentKind } from "./model/Vocabulary";

/**
 * The rules of the domain that read another aggregate than the one a command is sent to, which `handle` cannot, as it
 * sees its own state only. The command bus runs them as each aggregate's `check`, before `handle`.
 *
 * - A text block of a document holds a text chunk of that document: `notInDocument` otherwise.
 * - A text end of a link, as it is created or its source is changed, is visible in the text chunk it names, both its
 *   characters: `spanNotVisible` otherwise.
 * - A command that access control passes on to the domain (`domainDefault`) is the creator's of the comment it is
 *   in: a comment, its details, a section of them, or a link from their text; or, for a link, the creator's of the
 *   link whose target is their own comment. `notCreator` otherwise. The creator is the actor of the comment's first
 *   event, a user or a guest.
 */
export type CheckError
  = | { kind: "notInDocument"; chunk: string }
    | { kind: "spanNotVisible"; chunk: string }
    | { kind: "notCreator" };

const ok: CheckResult = { ok: true };
const refused = (error: CheckError): CheckResult => ({ ok: false, error });

const chunkOf = async (load: CheckRequest["load"], id: string) =>
  (await load({ kind: "textChunk", id } satisfies Target)).state as TextChunkState | undefined;

/** How many aggregates up `commentAbove` follows, so a malformed cycle cannot hang it. */
const maxDepth = 16;

/** The aggregate a link end is in: the text chunk a text end names, or the referent it is. */
const targetOfEnd = (end: LinkEnd): Target =>
  (end.kind === "text" ? { kind: "textChunk", id: end.chunk } : { kind: "referent", id: end.id });

/**
 * The comment that `start` is in, with the facts of its stream, following each aggregate up: a text chunk to its
 * document, a document to the referent it is the details of, a section to its document, and a link to its source.
 */
const commentAbove = async (load: CheckRequest["load"], start: Target | undefined): Promise<Loaded | undefined> => {
  for (let current = start, depth = 0; current !== undefined && depth < maxDepth; depth += 1) {
    const loaded = await load(current);
    current = above(current, loaded.state);
    if (current === undefined && (loaded.state as ReferentState | undefined)?.kind === ReferentKind.comment) return loaded;
  }
  return undefined;
};

/** The aggregate above `target` on the way to a comment, or `undefined` at a comment or where the way ends. */
const above = (target: Target, state: unknown): Target | undefined => {
  if (state === undefined) return undefined;
  switch (target.kind) {
    case "textChunk":
      return { kind: "document", id: (state as TextChunkState).document };
    case "document": {
      const referent = Details.referentOf(target.id as DocumentId);
      return referent === undefined ? undefined : { kind: "referent", id: referent };
    }
    case "referent": {
      const referent = state as ReferentState;
      return referent.kind === ReferentKind.section ? { kind: "document", id: referent.parent.id } : undefined;
    }
    case "link":
      return targetOfEnd((state as LinkState).source);
    default:
      return undefined;
  }
};

/** Where a command starts its way up to a comment: its target, or, for one that creates it, what its payload names. */
const startOf = async ({ target, command, facts }: CheckRequest): Promise<Target | undefined> => {
  if (facts.revision > 0) return target;
  const payload = command.payload as Record<string, unknown>;
  switch (target.kind) {
    case "referent": {
      const parent = payload.parent as ReferentParent | undefined;
      return parent?.kind === "document" ? { kind: "document", id: parent.id } : undefined;
    }
    case "document": {
      const referent = Details.referentOf(target.id as DocumentId);
      return referent === undefined ? undefined : { kind: "referent", id: referent };
    }
    case "textChunk":
      return typeof payload.document === "string" ? { kind: "document", id: payload.document } : undefined;
    default:
      return undefined;
  }
};

/** Whether `loaded` is a comment that `actor` created. */
const isOwnComment = (loaded: Loaded | undefined, actor: Actor | undefined): boolean =>
  (loaded?.state as ReferentState | undefined)?.kind === ReferentKind.comment && Actor.same(loaded?.facts.created?.actor, actor);

const notCreator = refused({ kind: "notCreator" });

/** The rule of a command passed on to the domain: it is the creator's of the comment it is in. */
const creatorOfComment = async (request: CheckRequest): Promise<CheckResult> => {
  if (request.command.metadata.authority !== "domainDefault") return ok;
  const comment = await commentAbove(request.load, await startOf(request));
  return isOwnComment(comment, request.command.metadata.actor) ? ok : notCreator;
};

/**
 * The rule of a link command passed on to the domain: every source it has or is given is in a comment the actor
 * created, or the actor creates the link or created it, and every target it has or is given is their own comment.
 */
const creatorOfLink = async ({ command, facts, target, load }: CheckRequest): Promise<CheckResult> => {
  if (command.metadata.authority !== "domainDefault") return ok;
  const actor = command.metadata.actor;
  const current = facts.revision > 0 ? (await load(target)).state as LinkState | undefined : undefined;
  const payload = command.payload as { source?: LinkEnd; target?: LinkEnd };
  const sources = [current?.source, payload.source].filter((end): end is LinkEnd => end !== undefined);
  const targets = [current?.target, payload.target].filter((end): end is LinkEnd => end !== undefined);
  const inOwnComments = await Promise.all(sources.map(async (end) => isOwnComment(await commentAbove(load, targetOfEnd(end)), actor)));
  if (sources.length > 0 && inOwnComments.every(Boolean)) return ok;
  const mine = current === undefined || Actor.same(facts.created?.actor, actor);
  const toOwnComments = await Promise.all(targets.map(async (end) =>
    end.kind === "referent" && isOwnComment(await load({ kind: "referent", id: end.id }), actor)));
  return mine && targets.length > 0 && toOwnComments.every(Boolean) ? ok : notCreator;
};

/** `check` after the rule of commands passed on to the domain. */
const after = (rule: (request: CheckRequest) => Promise<CheckResult>, check?: (request: CheckRequest) => Promise<CheckResult>) =>
  async (request: CheckRequest): Promise<CheckResult> => {
    const passed = await rule(request);
    if (!passed.ok || !check) return passed;
    return check(request);
  };

/** The check of the document aggregate: a text block names a text chunk of the document it is added to. */
const document = async ({ target, command, load }: CheckRequest): Promise<CheckResult> => {
  if (command.kind !== "addBlock") return ok;
  const { block } = command.payload as { block: { kind: string; chunk?: string } };
  if (block.kind !== "text" || block.chunk === undefined) return ok;
  const chunk = await chunkOf(load, block.chunk);
  return chunk?.document === target.id ? ok : refused({ kind: "notInDocument", chunk: block.chunk });
};

/** The check of the link aggregate: a text source, as it is set, is visible in the text chunk it names. */
const link = async ({ command, load }: CheckRequest): Promise<CheckResult> => {
  if (command.kind !== "create" && command.kind !== "resource") return ok;
  const { source } = command.payload as { source: LinkEnd };
  if (source.kind !== "text") return ok;
  const chunk = await chunkOf(load, source.chunk);
  const shown = chunk !== undefined
    && Placement.isVisible(chunk.placement, source.start) && Placement.isVisible(chunk.placement, source.end);
  return shown ? ok : refused({ kind: "spanNotVisible", chunk: source.chunk });
};

export const Checks = {
  document: after(creatorOfComment, document),
  link: after(creatorOfLink, link),
  referent: after(creatorOfComment),
  textChunk: after(creatorOfComment),
};
