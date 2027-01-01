import type { DocumentId } from "@/core/domain/id";
import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import { Blocks, type DocumentState } from "@/core/domain/model/Document";
import type { LinkState } from "@/core/domain/model/Link";
import { History, type HistoryCursor, type HistoryEntry } from "@/core/domain/readModel/History";
import { streamOf, targetOf, type Target } from "@/shared/core/es/runtime/Command";
import { syncLogger } from "@/web/logger";

import type { Arrival, ClientSession } from "./ClientSession";

export type RequestStatus = "loading" | "failed" | "unreadable" | "read";

export type HistoryFeed = {
  /** The latest first. */
  entries: () => readonly HistoryEntry[];
  /** Reading the latest entries again shows only when it fails. */
  status: () => RequestStatus;
  hasMore: () => boolean;
  /** Reads older entries. */
  more: () => void;
  /** Reads what failed. */
  retry: () => void;
  close: () => void;
};

export const historyPageSize = 20;

/** Of a request. */
const longestPage = 100;

/**
 * Keeps the history of a body up to date until it is closed, with the events of its streams, which it retains. Only
 * when some were missed does it read the latest entries again.
 */
export const createHistoryFeed = (p: {
  session: ClientSession;
  document: DocumentId;
  onChange: () => void;
}): HistoryFeed => {
  const { session } = p;
  const document = { kind: "document", id: p.document };
  let entries: readonly HistoryEntry[] = [];
  let next: HistoryCursor | undefined;
  let status: RequestStatus = "loading";
  let covered = new Map<string, number>();
  let reading: "latest" | "older" | undefined;
  let failed: "latest" | "older" | undefined;
  /** What arrived while the latest entries are read, which may or may not be in them. */
  let waiting: Arrival[] = [];
  let closed = false;

  const held = new Map<string, () => void>();
  const watched = new Map<string, () => void>();
  const hold = (target: Target) => {
    if (!held.has(streamOf(target))) held.set(streamOf(target), session.retain(target));
  };
  /** A text chunk and a link stay held once they are gone, as their changes stay in the history. */
  const holdParts = () => {
    const blocks = (session.view(document) as DocumentState | undefined)?.blocks ?? [];
    for (const id of Blocks.chunksOf(blocks)) {
      hold({ kind: "textChunk", id });
      if (!watched.has(id)) watched.set(id, session.watch({ kind: "linksOfChunk", chunk: id }));
    }
    for (const chunk of watched.keys()) {
      for (const id of session.answer({ kind: "linksOfChunk", chunk }) ?? []) hold({ kind: "link", id });
    }
  };

  /** Of a text chunk that went to another document, or a link on one. */
  const isAway = (stream: string): boolean => {
    const target = targetOf(stream);
    if (target.kind === "document") return false;
    const source = target.kind === "link" ? (session.view(target) as LinkState | undefined)?.source : undefined;
    const chunk = target.kind === "link" ? source?.kind === "text" && source.chunk : target.id;
    const state = chunk ? session.view({ kind: "textChunk", id: chunk }) as TextChunkState | undefined : undefined;
    return state !== undefined && state.document !== p.document;
  };

  const read = async (what: "latest" | "older"): Promise<void> => {
    if (reading || closed) return;
    reading = what;
    failed = undefined;
    if (what === "older" || entries.length === 0) status = "loading";
    p.onChange();
    try {
      const page = await session.history(what === "older"
        ? { document: p.document, before: next, limit: historyPageSize }
        : { document: p.document, limit: Math.min(Math.max(entries.length, historyPageSize), longestPage) });
      if (closed) return;
      status = page ? "read" : "unreadable";
      if (page && what === "latest") covered = History.covered(page);
      entries = what === "older" ? [...entries, ...page?.entries ?? []] : page?.entries ?? [];
      next = page?.next;
    } catch (error) {
      if (closed) return;
      syncLogger.warn("The history could not be read: {error}", { error });
      status = "failed";
      failed = what;
    }
    reading = undefined;
    for (const arrival of waiting.splice(0)) take(arrival);
    p.onChange();
  };

  const take = ({ stream, revision, events }: Arrival) => {
    if (reading === "latest") {
      waiting.push({ stream, revision, events });
      return;
    }
    if (status === "unreadable") return;
    const known = covered.get(stream) ?? 0;
    if (revision <= known) return;
    if (isAway(stream)) {
      covered.set(stream, revision);
      return;
    }
    let last = known;
    let extended: readonly HistoryEntry[] | undefined = failed === "latest" ? undefined : entries;
    for (const event of events) {
      if (event.revision <= known || !extended) continue;
      if (History.isOfBody(event)) extended = event.revision === last + 1 ? History.extend(extended, event) : undefined;
      last = event.revision;
    }
    if (!extended || last !== revision) {
      if (reading) waiting.push({ stream, revision, events: [] });
      else void read("latest");
      return;
    }
    entries = extended;
    covered.set(stream, revision);
    p.onChange();
  };

  const stops = [
    session.subscribe(holdParts),
    session.onArrival((arrival) => {
      if (held.has(arrival.stream)) take(arrival);
    }),
  ];
  hold(document);
  holdParts();
  void read("latest");

  return {
    entries: () => entries,
    status: () => status,
    hasMore: () => next !== undefined,
    more: () => void read("older"),
    retry: () => void read(failed ?? "latest"),
    close: () => {
      closed = true;
      for (const stop of [...stops, ...held.values(), ...watched.values()]) stop();
    },
  };
};
