import { targetOf } from "@/shared/core/es/runtime/Command";
import type { ProcessCommand, ProcessInput } from "@/shared/core/es/runtime/Process";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import type { DocumentId } from "../id";
import type { Block } from "./Document";

/**
 * What a block holds goes on to belong to the document that the block moved into. An undo moves the block back by the
 * same event, so that this takes it back too.
 *
 *   ```text
 *   document: blockMovedIn (from d) ─▶ text chunk or section: moveAsPartOf (document, from d) ─▶ movedAsPart
 *                                                             └─ refused (of neither document; it stays)
 *   ```
 */
const step = (_state: undefined, input: ProcessInput): { state: undefined; commands: ProcessCommand[] } => {
  if (input.kind !== "event" || input.event.kind !== "blockMovedIn") return { state: undefined, commands: [] };
  const { block, from } = input.event.payload as { block: Block; from: DocumentId };
  return {
    state: undefined,
    commands: [{
      target: block.kind === "text" ? { kind: "textChunk", id: block.chunk } : { kind: "referent", id: block.referent },
      idempotencyKey: `${input.event.metadata.id}/move`,
      kind: "moveAsPartOf",
      payload: { document: targetOf((input.event as StoredEvent).stream).id, from },
    }],
  };
};

const correlate = (input: ProcessInput): string | undefined => {
  if (input.kind === "rejected") return input.correlationId;
  return input.event.kind === "blockMovedIn" ? input.event.metadata.id : undefined;
};

export const MovedBlock = { step, correlate };
