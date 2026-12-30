import { PieceId } from "@/core/domain/id";
import type { RejectedEdit } from "@/web/text/EditStatus";
import type { RemovedText } from "@/web/text/TextDiff";
import type { VisibleChar } from "@/web/text/VisibleText";

import { noLineStyles, type Shown } from "./TextRuns";

const charsOf = (text: string): VisibleChar[] => {
  const piece = PieceId.generate();
  return Array.from(text, (char, offset) => ({ text: char, ref: { piece, offset } }));
};

const [before, part, rest] = ["朝は晴れていて、", "昼から雨が降り、", "夜には星が見えた。"];
const [withPart, withoutPart] = [charsOf(before + part + rest), charsOf(before + rest)];
const partStart = Array.from(before).length;
const partEnd = partStart + Array.from(part).length;
const after = partStart - 1;

const plain = { marks: [], lineStyles: noLineStyles };

const rejectionOf = (kind: string): RejectedEdit => ({
  id: kind,
  command: { kind, payload: {} } as unknown as RejectedEdit["command"],
  error: { kind: "forbidden", reason: { kind: "needsRole", role: "editor" } },
});

const removedOf = (text: string): RemovedText => ({ kind: "removed", key: `removed:${text}`, after, text, spans: [] });

/** One sentence whose middle is removed or was to be written, in each status that a text shows. */
export const sampleShown = {
  settled: { ...plain, chars: withPart, status: { chars: [], statusOnly: [] } },
  removing: { ...plain, chars: withoutPart, status: { chars: [], statusOnly: [{ kind: "removing", key: "removing", after, text: part }] } },
  rejectedRemoval: {
    ...plain,
    chars: withPart,
    status: {
      chars: withPart.map((_, index) =>
        (index >= partStart && index < partEnd ? { kind: "rejected", rejection: rejectionOf("removeRange") } : undefined)),
      statusOnly: [],
    },
  },
  rejectedWrite: {
    ...plain,
    chars: withoutPart,
    status: { chars: [], statusOnly: [{ kind: "rejectedWrite", key: "rejectedWrite", after, text: part, rejection: rejectionOf("writeText") }] },
  },
  removedOfDiff: { ...plain, chars: withoutPart, status: { chars: [], statusOnly: [removedOf(part)], moved: false } },
  removedLineOfDiff: { ...plain, chars: withoutPart, status: { chars: [], statusOnly: [removedOf(`${part}\n`)], moved: false } },
} satisfies Record<string, Shown>;
