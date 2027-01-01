import { Actor } from "@/shared/core/es/Actor";
import { streamOf } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import type { DocumentId } from "../id";
import type { Block } from "../model/Document";

/** By stream, the revision of its oldest event read so far. A stream that is missing had no event to read then. */
export type HistoryCursor = Readonly<Record<string, number>>;

/** `from` and `to` are inclusive. */
export type StreamChange = { stream: string; from: number; to: number };

/** `actor` is missing when nobody made the changes but the system. */
export type HistoryEntry = { actor?: Actor; began: number; ended: number; changes: readonly StreamChange[] };

/** The latest entry first. `next` is missing at the end of the history. */
export type HistoryPage = { entries: readonly HistoryEntry[]; next?: HistoryCursor };

/**
 * The latest events of `stream` before revision `before`, or of all when it is `undefined`, the latest first. As many
 * as is convenient, and none only when there are none.
 */
export type ReadBefore = (stream: string, before: number | undefined) => Promise<readonly StoredEvent[]>;

/** The links whose text source is or ever was in `chunk`. None when the reader may not read `chunk`. */
export type LinksEverOf = (chunk: string) => Promise<readonly string[]>;

/** In milliseconds. */
const longestPause = 10 * 60 * 1000;

const isWithinPause = (later: StoredEvent, earlier: StoredEvent): boolean =>
  later.metadata.timestamp - earlier.metadata.timestamp <= longestPause;

const isOfSystem = ({ metadata: { actor } }: StoredEvent): boolean => actor === undefined || actor.kind === "system";

async function* streamLatestFirst(read: ReadBefore, stream: string, before: number | undefined): AsyncGenerator<StoredEvent> {
  for (let at = before; ;) {
    const events = await read(stream, at);
    if (events.length === 0) return;
    yield* events;
    at = events.at(-1)!.revision;
  }
}

/** By time, but never against the order of a stream, whose times may go back a little. */
async function* mergeLatestFirst(sources: readonly AsyncGenerator<StoredEvent>[]): AsyncGenerator<StoredEvent> {
  const heads = await Promise.all(sources.map(async (source) => ({ source, event: (await source.next()).value as StoredEvent | undefined })));
  for (;;) {
    let latest: { source: AsyncGenerator<StoredEvent>; event: StoredEvent | undefined } | undefined;
    for (const head of heads) {
      if (head.event && (!latest?.event || head.event.metadata.timestamp > latest.event.metadata.timestamp)) latest = head;
    }
    if (!latest?.event) return;
    yield latest.event;
    latest.event = (await latest.source.next()).value as StoredEvent | undefined;
  }
}

/**
 * Each event of an actor with those of the system that followed from it, which come first. Those of the system that
 * follow nothing within the pause are a run of their own.
 */
async function* runsOf(events: AsyncIterable<StoredEvent>): AsyncGenerator<StoredEvent[]> {
  let run: StoredEvent[] = [];
  for await (const event of events) {
    const last = run.at(-1);
    if (last && !isWithinPause(last, event)) {
      yield run;
      run = [];
    }
    run.push(event);
    if (isOfSystem(event)) continue;
    yield run;
    run = [];
  }
  if (run.length > 0) yield run;
}

const joins = (entry: readonly StoredEvent[], run: readonly StoredEvent[]): boolean => {
  const [later, latest] = [entry.at(-1)!, run[0]!];
  const [actor, other] = [later.metadata.actor, run.at(-1)!.metadata.actor];
  return isWithinPause(later, latest) && (Actor.is(actor, other) || (actor === undefined && other === undefined));
};

const entryOf = (events: readonly StoredEvent[]): HistoryEntry => {
  const changes = new Map<string, StreamChange>();
  for (const { stream, revision } of events) {
    changes.set(stream, { stream, from: revision, to: changes.get(stream)?.to ?? revision });
  }
  const times = events.map(({ metadata }): number => metadata.timestamp);
  const oldest = events.at(-1)!;
  return {
    ...(isOfSystem(oldest) ? {} : { actor: oldest.metadata.actor! }),
    began: times.reduce((a, b) => Math.min(a, b)),
    ended: times.reduce((a, b) => Math.max(a, b)),
    changes: [...changes.values()],
  };
};

const readAll = async (read: ReadBefore, stream: string): Promise<StoredEvent[]> => {
  const events: StoredEvent[] = [];
  for await (const event of streamLatestFirst(read, stream, undefined)) events.push(event);
  return events;
};

/** Those that a block of the document holds or ever held. */
const chunksOf = (events: readonly StoredEvent[]): string[] => {
  const chunks = events.flatMap(({ kind, payload }) => {
    if (kind !== "blockAdded" && kind !== "blockRestored") return [];
    const { block } = payload as { block: Block };
    return block.kind === "text" ? [block.chunk] : [];
  });
  return [...new Set(chunks)];
};

/**
 * Up to `limit` entries before `before`, the `next` of the page read last, or the latest ones without it. Entries are
 * joined by neighbors alone, so where a page starts does not change them. A stream that `read` gives nothing of, as the
 * reader may not read it, is left out.
 */
const page = async (p: {
  document: DocumentId;
  before?: HistoryCursor | undefined;
  limit: number;
  read: ReadBefore;
  linksEverOf: LinksEverOf;
}): Promise<HistoryPage> => {
  const documentStream = streamOf({ kind: "document", id: p.document });
  const chunks = chunksOf(await readAll(p.read, documentStream));
  const links = new Set((await Promise.all(chunks.map(p.linksEverOf))).flat());
  const streams = [
    documentStream,
    ...chunks.map((id) => streamOf({ kind: "textChunk", id })),
    ...[...links].map((id) => streamOf({ kind: "link", id })),
  ];
  const next: Record<string, number> = {};
  const sources = streams.flatMap((stream) => {
    const before = p.before?.[stream];
    if (p.before && before === undefined) return [];
    if (before !== undefined) next[stream] = before;
    return [track(streamLatestFirst(p.read, stream, before), next)];
  });

  const entries: HistoryEntry[] = [];
  let entry: StoredEvent[] = [];
  const close = () => {
    entries.push(entryOf(entry));
    for (const { stream, revision } of entry) next[stream] = revision;
  };
  for await (const run of runsOf(mergeLatestFirst(sources))) {
    if (entry.length > 0 && !joins(entry, run)) {
      close();
      entry = [];
      if (entries.length === p.limit) return { entries, next };
    }
    entry.push(...run);
  }
  if (entry.length > 0) close();
  return { entries };
};

/** Notes in `next` the place before the first event, so that a stream none of whose events fit in the page is in it. */
async function* track(events: AsyncGenerator<StoredEvent>, next: Record<string, number>): AsyncGenerator<StoredEvent> {
  for await (const event of events) {
    next[event.stream] ??= event.revision + 1;
    yield event;
  }
}

/**
 * `entries` with the next event of one of its streams. `undefined` when the event is not the latest of all, so that the
 * entries have to be read again.
 */
const extend = (entries: readonly HistoryEntry[], event: StoredEvent): readonly HistoryEntry[] | undefined => {
  const { stream, revision, metadata: { actor, timestamp } } = event;
  const [latest, ...older] = entries;
  const joined = latest !== undefined && timestamp - latest.ended <= longestPause
    && (isOfSystem(event) || Actor.is(latest.actor, actor));
  if (!joined) return latest && timestamp < latest.ended ? undefined : [entryOf([event]), ...entries];
  const from = latest.changes.find((change) => change.stream === stream)?.from ?? revision;
  return [{
    ...latest,
    began: Math.min(latest.began, timestamp),
    ended: Math.max(latest.ended, timestamp),
    changes: [{ stream, from, to: revision }, ...latest.changes.filter((change) => change.stream !== stream)],
  }, ...older];
};

/** By stream, the latest revision that the latest page covers. A stream that is missing had no event to read. */
const covered = ({ entries, next }: HistoryPage): Map<string, number> => {
  const revisions = new Map(Object.entries(next ?? {}).map(([stream, before]) => [stream, before - 1]));
  for (const { changes } of [...entries].reverse()) for (const { stream, to } of changes) revisions.set(stream, to);
  return revisions;
};

export const History = { page, extend, covered };
