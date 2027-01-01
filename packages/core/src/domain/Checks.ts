import { Actor } from "@/shared/core/es/Actor";
import type { CheckRequest, CheckResult, Loaded } from "@/shared/core/es/runtime/Aggregate";
import type { Target } from "@/shared/core/es/runtime/Command";

import { Details, type DocumentId } from "./id";
import { Placement } from "./editing/Placement";
import type { TextChunkState } from "./editing/TextChunk";
import type { LinkEnd, LinkState } from "./model/Link";
import type { ReferentParent, ReferentState } from "./model/Referent";
import { ReferentKind } from "./model/Vocabulary";

export type CheckError
  = | { kind: "notInDocument"; chunk: string }
    | { kind: "notMovable"; block: string }
    | { kind: "spanNotVisible"; chunk: string }
    | { kind: "notCreator" };

const ok: CheckResult = { ok: true };
const refused = (error: CheckError): CheckResult => ({ ok: false, error });

const chunkOf = async (load: CheckRequest["load"], id: string) =>
  (await load({ kind: "textChunk", id } satisfies Target)).state as TextChunkState | undefined;

/** A malformed cycle must not hang `commentAbove`. */
const maxDepth = 16;

const targetOfEnd = (end: LinkEnd): Target =>
  (end.kind === "text" ? { kind: "textChunk", id: end.chunk } : { kind: "referent", id: end.id });

const commentAbove = async (load: CheckRequest["load"], start: Target | undefined): Promise<Loaded | undefined> => {
  for (let current = start, depth = 0; current !== undefined && depth < maxDepth; depth += 1) {
    const loaded = await load(current);
    current = above(current, loaded.state);
    if (current === undefined && (loaded.state as ReferentState | undefined)?.kind === ReferentKind.comment) return loaded;
  }
  return undefined;
};

/** `undefined` at a comment, or where the way up ends. */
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

/** For a command that creates its target, what the payload names. */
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

const isOwnComment = (loaded: Loaded | undefined, actor: Actor | undefined): boolean =>
  (loaded?.state as ReferentState | undefined)?.kind === ReferentKind.comment && Actor.same(loaded?.facts.created?.actor, actor);

const notCreator = refused({ kind: "notCreator" });

/** For a command that access control passes on to the domain. */
const creatorOfComment = async (request: CheckRequest): Promise<CheckResult> => {
  if (request.command.metadata.authority !== "domainDefault") return ok;
  const comment = await commentAbove(request.load, await startOf(request));
  return isOwnComment(comment, request.command.metadata.actor) ? ok : notCreator;
};

/**
 * For a command that access control passes on to the domain: every source the link has or is given is in a comment the
 * actor created, or the link is the actor's own, and every target is their own comment.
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

const after = (rule: (request: CheckRequest) => Promise<CheckResult>, check?: (request: CheckRequest) => Promise<CheckResult>) =>
  async (request: CheckRequest): Promise<CheckResult> => {
    const passed = await rule(request);
    if (!passed.ok || !check) return passed;
    return check(request);
  };

type Held = { kind: "text"; chunk: string } | { kind: "embed"; referent: string };

const isWithin = async (load: CheckRequest["load"], target: Target, section: string): Promise<boolean> => {
  for (let current: Target | undefined = target, depth = 0; current !== undefined && depth < maxDepth; depth += 1) {
    if (current.id === section) return true;
    current = above(current, (await load(current)).state);
  }
  return false;
};

/**
 * Refused when what the block holds belongs to another document than `from` by now, such as once another user moved it,
 * and for a section moved into itself. What access control passes on to the domain has to come out of a comment of the
 * actor's own too.
 */
const moveIn = async ({ target, command, load }: CheckRequest): Promise<CheckResult> => {
  const { block, from } = command.payload as { block: { id: string } & Held; from: string };
  const held: Target = block.kind === "text" ? { kind: "textChunk", id: block.chunk } : { kind: "referent", id: block.referent };
  if (command.metadata.authority === "domainDefault" && !isOwnComment(await commentAbove(load, held), command.metadata.actor)) return notCreator;
  const { state } = await load(held);
  const refusal = refused({ kind: "notMovable", block: block.id });
  if (above(held, state)?.id !== from) return refusal;
  return block.kind === "embed" && await isWithin(load, target, block.referent) ? refusal : ok;
};

const document = async (request: CheckRequest): Promise<CheckResult> => {
  const { target, command, load } = request;
  if (command.kind === "moveBlockIn") return moveIn(request);
  if (command.kind !== "addBlock" && command.kind !== "restoreBlock") return ok;
  const { block } = command.payload as { block: { kind: string; chunk?: string } };
  if (block.kind !== "text" || block.chunk === undefined) return ok;
  const chunk = await chunkOf(load, block.chunk);
  return chunk?.document === target.id ? ok : refused({ kind: "notInDocument", chunk: block.chunk });
};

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
