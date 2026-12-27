import type { Loaded } from "@/shared/core/es/runtime/Aggregate";

/** `stale`: what is held was written as another version, and is of no use but to tell that the stream exists. */
export type HeldState = { kind: "none" } | { kind: "stale" } | { kind: "held"; loaded: Loaded };

export type StateTable = {
  read: (stream: string) => HeldState;
  write: (stream: string, loaded: Loaded) => void;
};

/** Code units per row: 3 MB in UTF-8 at most, under the 8 MB a row may hold. */
const partLength = 1_000_000;

/** `text` in parts of at most `length` code units, none of which cuts a surrogate pair, as UTF-8 cannot hold half of one. */
export const partsOf = (text: string, length = partLength): string[] => {
  const parts: string[] = [];
  for (let from = 0; from < text.length;) {
    let to = Math.min(from + length, text.length);
    const last = text.charCodeAt(to - 1);
    if (to < text.length && last >= 0xd800 && last <= 0xdbff && to - 1 > from) to -= 1;
    parts.push(text.slice(from, to));
    from = to;
  }
  return parts;
};

/** The latest state kept of each stream, as JSON, marked with `version`. */
export const createStateTable = (storage: DurableObjectStorage, version: number): StateTable => {
  storage.sql.exec(`CREATE TABLE IF NOT EXISTS states (
    stream TEXT NOT NULL, part INTEGER NOT NULL, version INTEGER NOT NULL, json TEXT NOT NULL, PRIMARY KEY (stream, part)
  )`);
  return {
    read: (stream) => {
      const rows = storage.sql
        .exec<{ version: number; json: string }>("SELECT version, json FROM states WHERE stream = ? ORDER BY part", stream)
        .toArray();
      if (rows.length === 0) return { kind: "none" };
      if (rows[0]!.version !== version) return { kind: "stale" };
      return { kind: "held", loaded: JSON.parse(rows.map((row) => row.json).join("")) as Loaded };
    },
    write: (stream, loaded) => storage.transactionSync(() => {
      storage.sql.exec("DELETE FROM states WHERE stream = ?", stream);
      partsOf(JSON.stringify(loaded)).forEach((json, part) => {
        storage.sql.exec("INSERT INTO states (stream, part, version, json) VALUES (?, ?, ?, ?)", stream, part, version, json);
      });
    }),
  };
};
