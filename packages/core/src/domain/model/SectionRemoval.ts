import { targetOf } from "@/shared/core/es/runtime/Command";
import type { ProcessCommand, ProcessInput } from "@/shared/core/es/runtime/Process";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import type { BlockContent } from "./Document";

/**
 * The referent decides, and refuses when it is no section of that document, so the process has no state and reads
 * nothing but the event.
 *
 *   ```text
 *   document: blockRemoved (embed r) ─▶ referent r: deleteAsPartOf (document) ─▶ deleted
 *                                                   └─ refused (another document's, or no section; it stays)
 *   ```
 */
const step = (_state: undefined, input: ProcessInput): { state: undefined; commands: ProcessCommand[] } => {
  if (input.kind !== "event" || input.event.kind !== "blockRemoved") return { state: undefined, commands: [] };
  const { content } = input.event.payload as { content: BlockContent };
  if (content.kind !== "embed") return { state: undefined, commands: [] };
  return {
    state: undefined,
    commands: [{
      target: { kind: "referent", id: content.referent },
      idempotencyKey: `${input.event.metadata.id}/delete`,
      kind: "deleteAsPartOf",
      payload: { document: targetOf((input.event as StoredEvent).stream).id },
    }],
  };
};

const correlate = (input: ProcessInput): string | undefined => {
  if (input.kind === "rejected") return input.correlationId;
  return input.event.kind === "blockRemoved" ? input.event.metadata.id : undefined;
};

export const SectionRemoval = { step, correlate };
