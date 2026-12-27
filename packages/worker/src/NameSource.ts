import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import { Details, type DocumentId } from "@/core/domain/id";
import type { DocumentState } from "@/core/domain/model/Document";
import { derivedName, leadingLine } from "@/core/domain/readModel/NameIndex";
import type { Loader } from "@/shared/core/app/server/CommandBus";
import { Command, type AnyCommand } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import { targetOf, type Cause } from "./Env";

/**
 * Keeps the derived name of a referent in step with its details, from the Aggregate DOs of their document and its text
 * chunks: a text chunk sends the document its first line when that changes, and the document sends the referent the
 * name its blocks and those lines give when that changes. Each notes what it sent once it has arrived, so one that
 * failed is sent again.
 */
export const createNameSource = (p: {
  storage: DurableObjectStorage;
  load: Loader;
  textOf: (piece: string) => string | undefined;
  sendLine: (document: string, chunk: string, line: string, cause: Cause) => Promise<void>;
  sendName: (referent: string, command: AnyCommand) => Promise<unknown>;
}) => {
  const { sql, kv } = p.storage;
  sql.exec("CREATE TABLE IF NOT EXISTS leading_lines (chunk TEXT PRIMARY KEY, line TEXT NOT NULL)");
  let naming: Promise<void> = Promise.resolve();

  const lineOf = (chunk: string): string =>
    sql.exec<{ line: string }>("SELECT line FROM leading_lines WHERE chunk = ?", chunk).toArray()[0]?.line ?? "";

  const nameNow = async (document: string, cause: Cause): Promise<void> => {
    const referent = Details.referentOf(document as DocumentId);
    const state = (await p.load({ kind: "document", id: document })).state as DocumentState | undefined;
    if (referent === undefined || !state) return;
    const name = derivedName(state.blocks, lineOf) ?? null;
    if (name === (kv.get<string | null>("sentName") ?? null)) return;
    // The name is in the key, as the same cause may be handled again after a line changed.
    await p.sendName(referent, Command.create("deriveName", { name }, {
      idempotencyKey: `${cause.id}/name/${referent}/${name}`, now: cause.timestamp,
    }));
    kv.put("sentName", name);
  };

  /** One at a time, so that the name sent last is the one the latest lines give. */
  const deriveName = (document: string, cause: Cause): Promise<void> => {
    const next = naming.catch(() => {}).then(() => nameNow(document, cause));
    naming = next;
    return next;
  };

  return {
    /** Sends on what `event`, stored here, changes. */
    follow: async (event: StoredEvent): Promise<void> => {
      const target = targetOf(event.stream);
      const cause: Cause = { id: event.metadata.id, timestamp: event.metadata.timestamp };
      if (target.kind === "document") await deriveName(target.id, cause);
      if (target.kind !== "textChunk") return;
      const { document, placement } = (await p.load(target)).state as TextChunkState;
      const line = leadingLine(placement, p.textOf);
      if (line === (kv.get<string>("sentLine") ?? "")) return;
      await p.sendLine(document, target.id, line, cause);
      kv.put("sentLine", line);
    },
    /** Takes the first line of `chunk`, a text chunk of `document`, whose Aggregate DO this is. */
    setLine: async (document: string, chunk: string, line: string, cause: Cause): Promise<void> => {
      sql.exec("INSERT OR REPLACE INTO leading_lines (chunk, line) VALUES (?, ?)", chunk, line);
      await deriveName(document, cause);
    },
  };
};
