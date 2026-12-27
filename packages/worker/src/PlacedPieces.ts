import type { Span } from "@/core/domain/model/Piece";
import type { AnyCommand } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import type { PieceTexts } from "./Env";

const spansOf = (payload: unknown): readonly Span[] => (payload as { spans: Span[] }).spans;

/**
 * The text of the pieces that a text chunk places, in the storage of its Aggregate DO: of those written in it, from its
 * events, and of those a move placed in it, as sent with the command. Made after the event store, whose table it reads.
 */
export const createPlacedPieces = (storage: DurableObjectStorage) => {
  const { sql } = storage;
  const written = "json_extract(json, '$.payload.piece.id')";
  sql.exec(`
    CREATE TABLE IF NOT EXISTS placed_pieces (id TEXT PRIMARY KEY, text TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS events_by_piece ON events (${written}) WHERE ${written} IS NOT NULL;
  `);

  const textOf = (piece: string): string | undefined =>
    sql.exec<{ text: string }>(
      `SELECT text FROM placed_pieces WHERE id = ?1
       UNION ALL SELECT json_extract(json, '$.payload.piece.text') AS text FROM events WHERE ${written} = ?1 LIMIT 1`,
      piece,
    ).toArray()[0]?.text;

  const textsOf = (spans: readonly Span[]): PieceTexts =>
    Object.fromEntries(spans.flatMap(({ piece }) => {
      const text = textOf(piece);
      return text === undefined ? [] : [[piece, text]];
    }));

  return {
    textOf,
    keep: (pieces: PieceTexts): void => {
      for (const [id, text] of Object.entries(pieces)) sql.exec("INSERT OR IGNORE INTO placed_pieces (id, text) VALUES (?, ?)", id, text);
    },
    /** The text that `command` places, to be sent with it. */
    placedBy: (command: AnyCommand): PieceTexts => (command.kind === "placeRange" ? textsOf(spansOf(command.payload)) : {}),
    /** The text that `events` place from elsewhere, which they do not hold themselves. */
    placedIn: (events: readonly StoredEvent[]): PieceTexts =>
      textsOf(events.filter((event) => event.kind === "rangePlaced").flatMap((event) => spansOf(event.payload))),
  };
};
