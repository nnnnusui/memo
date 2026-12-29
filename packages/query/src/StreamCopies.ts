import { aggregates } from "@/core/app/common/aggregates";
import { streamOf, type Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

export type StreamCopies = {
  /** Returns the events not held before. Throws on a gap in a stream before adding any, so all can be sent again. */
  add: (events: readonly StoredEvent[]) => readonly StoredEvent[];
  read: (stream: string, after: number) => StoredEvent[];
  /** The latest first. */
  readBefore: (stream: string, before: number | undefined) => StoredEvent[];
  state: (target: Target) => unknown;
  pieceText: (piece: string) => string | undefined;
};

type Copy = { events: StoredEvent[]; state: unknown; appliedCount: number };

export const createStreamCopies = (): StreamCopies => {
  const copies = new Map<string, Copy>();
  const pieceTexts = new Map<string, string>();

  return {
    add: (events) => {
      const revisions = new Map<string, number>();
      const added = events.filter(({ stream, revision }) => {
        const held = revisions.get(stream) ?? copies.get(stream)?.events.length ?? 0;
        if (revision <= held) return false;
        if (revision > held + 1) throw new Error(`${stream}: expected revision ${held + 1}, got ${revision}`);
        revisions.set(stream, revision);
        return true;
      });
      for (const event of added) {
        const copy = copies.get(event.stream) ?? { events: [], state: undefined, appliedCount: 0 };
        copy.events.push(event);
        copies.set(event.stream, copy);
        if (event.kind === "textWritten") {
          const { piece } = event.payload as { piece: { id: string; text: string } };
          pieceTexts.set(piece.id, piece.text);
        }
      }
      return added;
    },
    read: (stream, after) => copies.get(stream)?.events.slice(after) ?? [],
    readBefore: (stream, before) => (copies.get(stream)?.events ?? []).slice(0, before === undefined ? undefined : before - 1).reverse(),
    state: (target) => {
      const copy = copies.get(streamOf(target));
      const aggregate = aggregates[target.kind];
      if (!copy || !aggregate) return undefined;
      for (; copy.appliedCount < copy.events.length; copy.appliedCount++) {
        copy.state = aggregate.apply(copy.state, copy.events[copy.appliedCount]!);
      }
      return copy.state;
    },
    pieceText: (piece) => pieceTexts.get(piece),
  };
};
