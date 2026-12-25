import type { CheckRequest, CheckResult } from "@/shared/core/es/runtime/Aggregate";
import type { Target } from "@/shared/core/es/runtime/Command";

import { Placement } from "./editing/Placement";
import type { TextChunkState } from "./editing/TextChunk";
import type { LinkEnd } from "./model/Link";

/**
 * The rules of the domain that read another aggregate than the one a command is sent to, which `handle` cannot, as it
 * sees its own state only. The command bus runs them as each aggregate's `check`, before `handle`.
 *
 * - A text block of a document holds a text chunk of that document: `notInDocument` otherwise.
 * - A text end of a link, as it is created or its source is changed, is visible in the text chunk it names, both its
 *   characters: `spanNotVisible` otherwise.
 */
export type CheckError = { kind: "notInDocument"; chunk: string } | { kind: "spanNotVisible"; chunk: string };

const ok: CheckResult = { ok: true };
const refused = (error: CheckError): CheckResult => ({ ok: false, error });

const chunkOf = async (load: CheckRequest["load"], id: string) =>
  (await load({ kind: "textChunk", id } satisfies Target)).state as TextChunkState | undefined;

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

export const Checks = { document, link };
