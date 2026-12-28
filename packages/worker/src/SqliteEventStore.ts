import type { Loader } from "@/shared/core/app/server/CommandBus";
import { Loaded, type AnyAggregate } from "@/shared/core/es/runtime/Aggregate";
import { streamOf } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";
import type { EventStore } from "@/shared/core/infra/EventStore";

import { createStateTable } from "./StateTable";

/**
 * Over all the streams of a store, in the order they were stored. It is kept in storage, so that what is not yet
 * consumed outlives the instance.
 */
export type Lane = {
  /** At most `limit` events, and no more than one call over RPC holds. */
  next: (limit?: number) => StoredEvent[];
  consumed: (event: StoredEvent) => void;
  /** Moves back to before revision `revision` of `stream`. */
  rewind: (stream: string, revision: number) => void;
  /** Counts a failed attempt, and returns how many failed since the lane last moved. */
  failed: () => number;
};

export type SqliteEventStore = EventStore & {
  load: Loader;
  /** As many events after revision `after` as one call over RPC holds. */
  page: (stream: string, after: number) => StoredEvent[];
  /** As `page`, before revision `before` or the end of the stream, the latest first. */
  pageBefore: (stream: string, before: number | undefined) => StoredEvent[];
  lane: (name: string) => Lane;
};

/** `length`: the code units that end a page early, as an RPC message holds 32 MiB. */
const page = { events: 500, length: 4_000_000 };

type EventRow = { json: string };

const parse = ({ json }: EventRow): StoredEvent => JSON.parse(json) as StoredEvent;

/**
 * - `appended` is called in the transaction of the events, to set the alarm that has the lanes send them.
 * - `load` writes a snapshot once it had to apply `snapshotEvery` events since the last. One of another `stateVersion`
 *   is passed over.
 */
export const createSqliteEventStore = (p: {
  storage: DurableObjectStorage;
  aggregates: Readonly<Record<string, AnyAggregate>>;
  stateVersion: number;
  snapshotEvery?: number;
  appended?: () => void;
}): SqliteEventStore => {
  const { sql } = p.storage;
  const snapshotEvery = p.snapshotEvery ?? 100;
  sql.exec(`
    CREATE TABLE IF NOT EXISTS events (
      seq INTEGER PRIMARY KEY AUTOINCREMENT, stream TEXT NOT NULL, revision INTEGER NOT NULL, idempotency_key TEXT,
      json TEXT NOT NULL, UNIQUE (stream, revision)
    );
    CREATE INDEX IF NOT EXISTS events_by_key ON events (stream, idempotency_key) WHERE idempotency_key IS NOT NULL;
    CREATE TABLE IF NOT EXISTS lanes (name TEXT PRIMARY KEY, seq INTEGER NOT NULL, failures INTEGER NOT NULL);
  `);
  const snapshots = createStateTable(p.storage, p.stateVersion);

  const read = (stream: string, after: number): StoredEvent[] =>
    sql.exec<EventRow>("SELECT json FROM events WHERE stream = ? AND revision > ? ORDER BY revision", stream, after).toArray().map(parse);

  const pageOf = (rows: Iterable<EventRow>): StoredEvent[] => {
    const events: StoredEvent[] = [];
    let length = 0;
    for (const row of rows) {
      length += row.json.length;
      if (events.length > 0 && length > page.length) break;
      events.push(parse(row));
    }
    return events;
  };

  return {
    read: async (stream, after = 0) => read(stream, after),
    append: async (stream, expectedRevision, events) => p.storage.transactionSync(() => {
      const actual = sql.exec<{ revision: number }>("SELECT COALESCE(MAX(revision), 0) AS revision FROM events WHERE stream = ?", stream)
        .one().revision;
      if (actual !== expectedRevision) return { ok: false, error: { kind: "revisionConflict", actual } };
      events.forEach((event, index) => {
        const revision = expectedRevision + index + 1;
        const stored: StoredEvent = { ...event, stream, revision };
        sql.exec(
          "INSERT INTO events (stream, revision, idempotency_key, json) VALUES (?, ?, ?, ?)",
          stream, revision, event.metadata.idempotencyKey ?? null, JSON.stringify(stored),
        );
      });
      p.appended?.();
      return { ok: true, revision: expectedRevision + events.length };
    }),
    findByKey: async (stream, idempotencyKey) =>
      sql.exec<EventRow>("SELECT json FROM events WHERE stream = ? AND idempotency_key = ? ORDER BY revision", stream, idempotencyKey)
        .toArray().map(parse),
    load: async (target) => {
      const stream = streamOf(target);
      const snapshot = snapshots.read(stream);
      const from = snapshot.kind === "held" ? snapshot.loaded : Loaded.empty;
      const events = read(stream, from.facts.revision);
      const loaded = Loaded.fold(p.aggregates[target.kind], from, events);
      if (events.length >= snapshotEvery) snapshots.write(stream, loaded);
      return loaded;
    },
    page: (stream, after) => pageOf(sql.exec<EventRow>(
      "SELECT json FROM events WHERE stream = ? AND revision > ? ORDER BY revision LIMIT ?", stream, after, page.events,
    )),
    pageBefore: (stream, before) => pageOf(sql.exec<EventRow>(
      "SELECT json FROM events WHERE stream = ?1 AND (?2 IS NULL OR revision < ?2) ORDER BY revision DESC LIMIT ?3",
      stream, before ?? null, page.events,
    )),
    lane: (name) => {
      sql.exec("INSERT OR IGNORE INTO lanes (name, seq, failures) VALUES (?, 0, 0)", name);
      const moveTo = (stream: string, revision: number, offset: number) => sql.exec(
        "UPDATE lanes SET failures = 0, seq = (SELECT seq FROM events WHERE stream = ? AND revision = ?) + ? WHERE name = ?",
        stream, revision, offset, name,
      );
      return {
        next: (limit = page.events) => pageOf(sql.exec<EventRow>(
          "SELECT json FROM events WHERE seq > (SELECT seq FROM lanes WHERE name = ?) ORDER BY seq LIMIT ?", name, limit,
        )),
        consumed: ({ stream, revision }) => {
          moveTo(stream, revision, 0);
        },
        rewind: (stream, revision) => {
          moveTo(stream, revision, -1);
        },
        failed: () => sql.exec<{ failures: number }>("UPDATE lanes SET failures = failures + 1 WHERE name = ? RETURNING failures", name)
          .one().failures,
      };
    },
  };
};
