# List the history of a body

## Intent

Show who changed a body and when, latest first and a page at a time. This is the first of three steps toward readable
history: the list, then the body as it was at a point in time, then what changed between two such points. The list is
shaped so that the later two can start from any of its entries.

## Decisions

- **A history is that of one body:** the stream of a document and those of every text chunk that it holds or ever held.
  The events that added a block name those chunks, so one since taken out of the body is found too. An embedded section
  has a history of its own, and shows in that of the body around it only as an embed that was added, moved or removed.
- **A point in time names a state of a body,** not a revision, which counts the events of one stream. The server sets the
  time of every event. The clocks of two Durable Objects may differ a little, which is accepted.
- **An entry is a run of changes by one actor,** each at most 10 minutes from the next, over all the streams of the body.
  Only neighbors are joined, so entries never overlap in time even when two people edit at once: the body before and
  after an entry is then well defined, and where a page starts does not change how changes are joined.
- **An event of the system joins the change before it,** as it follows from what someone did. The text that a move
  between text chunks placed is thus not credited to who moved it, which is left to the plan of the UI for such moves.
- **An entry tells the revisions of each stream it covers,** besides the actor and the times of its first and last event.
- **The cursor is the revision that each stream was read down to,** rather than a time: revisions have no gaps or ties,
  so no change is skipped or told twice. A stream missing from the cursor is newer than the page before, and is left out.
- **Nothing new is stored.** The history is read from the events, so it covers what was written before this change. A
  table of entries can take its place behind the same request once reading a page is too slow.
- **The Projection DO of the document answers.** It asks that of each text chunk, which decides on its own whether the
  actor may read it and takes the events from its Aggregate DO, the only place that keeps them. A text chunk that the
  actor may not read is left out.
- **Whoever may read a body may read its history.** Removed text already reaches every reader with the pieces.
- **It is a request, not a subscription.** The list is read when it is opened and when more is asked for. It stays out of
  the replicas of `ClientSession`, which hold the present alone.

## Shape

```ts
/** `stream` → the revision whose events were read last; what comes before it is read next. */
type HistoryCursor = Readonly<Record<string, number>>;

type HistoryEntry = {
  actor?: Actor;
  began: number;
  ended: number;
  changes: { stream: string; from: number; to: number }[];
};

/** Without `next` at the end of the history. */
type HistoryPage = { entries: HistoryEntry[]; next?: HistoryCursor };
```

`POST /history` with `{ document, before?, limit }` answers a `HistoryPage`, and 404 for a document that the actor may not
read.

## Steps

1. [x] Put the reading of a stream name beside `streamOf`, in place of the copies in `@/core`, `@/query`, `@/worker` and
   `@/web`.
2. [x] `core/domain/readModel/History.ts`: the streams of a body, and the merging and joining of their events into pages,
   over a function that reads the events of a stream before a revision. Both query sides use it, as `@/worker` cannot
   depend on `@/query`.
3. [x] In memory: the events before a revision from `StreamCopies`, and `history` in `QuerySide` and `LocalServer`.
4. [x] On Durable Objects: a page of events before a revision in `SqliteEventStore`, the calls of the Aggregate DO and the
   Projection DO, and `POST /history`.
5. [x] `history` in the `Server` of `@/web`, for both servers.
6. [x] The list, opened from a memo, from the details of a referent and from an embedded section: the actor, the time and
   how many text blocks changed, a button for older entries, and a failed read shown in its place with a retry.
7. [x] The glossary, the architecture and the TODO.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | Edit as one actor within the interval, then as another, then after a longer pause | One entry for each run of edits | Pass (`History.spec.ts`) |
| T2 | Have two actors edit by turns | Entries that do not overlap | Pass (`History.spec.ts`) |
| T3 | Read pages one after another, adding events in between, and compare with one long page | The same entries, the added events left out | Pass (`History.spec.ts`) |
| T4 | Take a text chunk out of the body, then read the history | Its changes are still listed | Pass (`History.spec.ts`) |
| T5 | Edit inside an embedded section, then read the history of the body around it | The edit is not there | Pass (`History.spec.ts` of `@/server`, `history.spec.ts` of `@/worker`) |
| T6 | Give a text chunk an access that the actor may not read, then read the history; ask for a document they may not read | The text chunk is left out; 404 | Pass (the same) |
| T7 | Read a stream longer than one page of events | It is read to its start | Pass (`history.spec.ts`, 1200 events) |
| T8 | Run one scenario on both servers, and read the history of each | The same entries | Pass (the same scenario in both specs) |
| T9 | In the browser, edit a memo and open its history again | The edit shows in the first entry | Pass (`history.e2e.ts`) |
| T10 | In the browser, ask for older entries, and fail one read | Older entries follow; the failure shows in its place, and a retry reads them | Pass (`history.e2e.ts`) |
| T11 | `pnpm lint`, `pnpm test`, `pnpm test:e2e` | All pass | Pass (455 unit, 59 of the lint plugin, 63 in the browser) |

## Pending Checks

None.
