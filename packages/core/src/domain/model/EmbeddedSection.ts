import { targetOf } from "@/shared/core/es/runtime/Command";
import type { ProcessCommand, ProcessInput } from "@/shared/core/es/runtime/Process";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import type { Block, BlockContent } from "./Document";

type Asked = { kind: "deleteAsPartOf" | "restoreAsPartOf"; key: string; content: BlockContent };

const askedBy = ({ event }: Extract<ProcessInput, { kind: "event" }>): Asked | undefined => {
  if (event.kind === "blockRemoved") {
    return { kind: "deleteAsPartOf", key: "delete", content: (event.payload as { content: BlockContent }).content };
  }
  if (event.kind === "blockRestored") {
    return { kind: "restoreAsPartOf", key: "restore", content: (event.payload as { block: Block }).block };
  }
  return undefined;
};

/**
 * A section goes and comes back with its embed. The referent decides, and refuses when it is no section of that
 * document, so the process has no state and reads nothing but the event.
 *
 *   ```text
 *   document: blockRemoved (embed r)  ─▶ referent r: deleteAsPartOf (document)  ─▶ deleted
 *             blockRestored (embed r) ─▶             restoreAsPartOf (document) ─▶ restored
 *                                                    └─ refused (another document's, or no section; it stays)
 *   ```
 */
const step = (_state: undefined, input: ProcessInput): { state: undefined; commands: ProcessCommand[] } => {
  const asked = input.kind === "event" ? askedBy(input) : undefined;
  if (input.kind !== "event" || asked?.content.kind !== "embed") return { state: undefined, commands: [] };
  return {
    state: undefined,
    commands: [{
      target: { kind: "referent", id: asked.content.referent },
      idempotencyKey: `${input.event.metadata.id}/${asked.key}`,
      kind: asked.kind,
      payload: { document: targetOf((input.event as StoredEvent).stream).id },
    }],
  };
};

const correlate = (input: ProcessInput): string | undefined => {
  if (input.kind === "rejected") return input.correlationId;
  return askedBy(input) ? input.event.metadata.id : undefined;
};

export const EmbeddedSection = { step, correlate };
