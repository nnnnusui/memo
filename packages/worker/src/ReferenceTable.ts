import type { DiscoveryQuery } from "@/core/domain/readModel/DiscoveryIndex";

import type { ReferenceRecord } from "./Env";

type Kind = DiscoveryQuery["kind"];

type Row = { id: string; revision: number; present: number; piece: string | null };

const recordOf = (query: Kind, row: Row): ReferenceRecord =>
  ({ query, id: row.id, revision: row.revision, present: row.present === 1, ...(row.piece === null ? {} : { piece: row.piece }) });

/**
 * Who refers to the ID of a Durable Object. One that no longer does stays, as not present, so that an older record that
 * arrives late does not bring it back.
 */
export const createReferenceTable = ({ sql }: DurableObjectStorage) => {
  sql.exec(`
    CREATE TABLE IF NOT EXISTS reference_records (
      query TEXT NOT NULL, id TEXT NOT NULL, revision INTEGER NOT NULL, present INTEGER NOT NULL, piece TEXT, PRIMARY KEY (query, id)
    );
    CREATE TABLE IF NOT EXISTS answer_versions (query TEXT PRIMARY KEY, version INTEGER NOT NULL);
  `);

  const get = (query: Kind, id: string): ReferenceRecord | undefined => {
    const row = sql.exec<Row>("SELECT id, revision, present, piece FROM reference_records WHERE query = ? AND id = ?", query, id).toArray()[0];
    return row && recordOf(query, row);
  };

  return {
    get,
    /** `taken` is false when a later record is held. `changed`: whether the answer of its query changes. */
    put: (record: ReferenceRecord): { taken: boolean; changed: boolean } => {
      const { query, id, revision, present, piece } = record;
      const before = get(query, id);
      if (before && before.revision >= revision) return { taken: false, changed: false };
      sql.exec(
        `INSERT INTO reference_records (query, id, revision, present, piece) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT DO UPDATE SET revision = excluded.revision, present = excluded.present, piece = excluded.piece`,
        query, id, revision, present ? 1 : 0, piece ?? null,
      );
      const changed = (before?.present ?? false) !== present;
      if (changed) {
        sql.exec("INSERT INTO answer_versions (query, version) VALUES (?, 1) ON CONFLICT DO UPDATE SET version = version + 1", query);
      }
      return { taken: true, changed };
    },
    /** The records whose text end starts in one of `pieces`. */
    inPieces: (query: Kind, pieces: ReadonlySet<string>): ReferenceRecord[] =>
      sql.exec<Row>("SELECT id, revision, present, piece FROM reference_records WHERE query = ? AND piece IS NOT NULL", query)
        .toArray().map((row) => recordOf(query, row)).filter(({ piece }) => pieces.has(piece!)),
    /** The IDs of all its records, those not present included. */
    ever: (query: Kind): string[] =>
      sql.exec<{ id: string }>("SELECT id FROM reference_records WHERE query = ? ORDER BY rowid", query).toArray().map((row) => row.id),
    answer: (query: Kind): { ids: string[]; version: number } => ({
      ids: sql.exec<{ id: string }>("SELECT id FROM reference_records WHERE query = ? AND present = 1 ORDER BY rowid", query)
        .toArray().map((row) => row.id),
      version: sql.exec<{ version: number }>("SELECT version FROM answer_versions WHERE query = ?", query).toArray()[0]?.version ?? 0,
    }),
  };
};
