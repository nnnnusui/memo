import type { ReferentId } from "@/core/domain/id";
import type { HistoryEntry } from "@/core/domain/readModel/History";

/** `referent` is whose body it is. */
export type HistoryRow = { referent: ReferentId; entry: HistoryEntry };

type Part = { referent: ReferentId; entries: readonly HistoryEntry[]; hasMore: boolean };

/**
 * The latest first. Entries older than all that was read of a history that goes on are left out, as others of it may
 * come before them. `next` is the history to read further so that more show.
 */
export const mergeHistories = (parts: readonly Part[]): { rows: readonly HistoryRow[]; next?: ReferentId } => {
  const ends = parts.flatMap(({ referent, entries, hasMore }) => (hasMore ? [{ referent, at: entries.at(-1)?.ended ?? Infinity }] : []));
  const latest = ends.reduce<typeof ends[number] | undefined>((found, end) => (found && found.at >= end.at ? found : end), undefined);
  const rows = parts.flatMap(({ referent, entries }) => entries.map((entry) => ({ referent, entry })))
    .filter(({ entry }) => !latest || entry.ended >= latest.at)
    .sort((a, b) => b.entry.ended - a.entry.ended);
  return latest ? { rows, next: latest.referent } : { rows };
};
