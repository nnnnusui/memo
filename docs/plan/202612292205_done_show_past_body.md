# Show a body as it was

## Intent

Show a body as it was at a point in time that is chosen from its history. This is the second of the three steps that
[List the history of a body](202612281430_done_list_history.md) began: the list, then the body at one point, then what
changed between two. What is read and drawn here is what the third step compares.

## Decisions

- **A past body is named by a time,** as the streams of a body have no common revision. Each stream is folded up to its
  last event that the server gave this time or an earlier one. The last rather than the first later one ends it, as the
  times of a stream may go back a little.
- **Choosing an entry shows the body after it,** at the time of its last event. What the entry changed is left to the
  third step.
- **It replaces the body whose history it is, where that body is shown:** the memo for the history of a memo, the section
  alone for that of a section. The place on the page is thus kept, and what does not belong to the history is not changed
  by it.
- **A section in a past body is masked,** by its name alone. The history around it does not tell of its changes, so with
  its text shown the latest entry would not lead to the present, and some of what was written would be at no entry.
- **It is only read.** Leaving it, by the button over it, by the entry pressed again or by closing the history, shows the
  present again.
- **The events are folded by the Aggregate DO,** which holds them, so that only a state goes over RPC. It starts from the
  first event, as the snapshots hold the latest state alone. A snapshot before the time can take the place of the
  start once this is too slow.
- **The Projection DO of the document answers,** and that of each text chunk decides on its own who may read, as for the
  history. A text chunk that the actor may not read is missing from the answer, and told in its place.
- **Only the text that shows then is sent,** by the pieces that are visible then.
- **It is a request, not a subscription,** as the past does not change. It stays out of the replicas of `ClientSession`.
- **The annotations are those of the present,** laid over the characters that they refer to wherever these show in the
  past text. Those of the past would need every link that ever was on the text, and are left out.
- **What draws a text and a body is taken apart from what edits them first,** so that both the present and the past use
  it. The counter that has a memo recompute gives up the name revision, which the glossary gives to events.

## Shape

```ts
type PastBodyRequest = { document: DocumentId; at: number };

/** `chunks` misses those the reader may not read. `pieces` has the text that shows. */
type PastBody = {
  blocks: readonly Block[];
  chunks: Readonly<Record<string, TextChunkState>>;
  pieces: Readonly<Record<string, string>>;
};
```

`POST /history/body` with a `PastBodyRequest` answers a `PastBody`, and 404 for a document that the actor may not read.

## Steps

1. [x] Rename `createRevision` of `@/web`.
2. [x] Take the drawing of a text, of its annotations and of the layout of a body out of `EditableText`, `TextChunkView`
   and `BodyView`.
3. [x] `core/domain/readModel/PastBody.ts`: the state of a stream at a time, and the body made of such states over a
   function that reads one.
4. [x] In memory: `pastBody` in `QuerySide` and `LocalServer`.
5. [x] On Durable Objects: the calls of the Aggregate DO and the Projection DO, and `POST /history/body`.
6. [x] `pastBody` in the `Server` of `@/web`, for both servers, and in `ClientSession`.
7. [x] Choosing an entry in the history of a memo, of the details of a referent and of a section, the past body in its
   place, the way back, and a failed read told in its place with a retry.
8. [x] The glossary, the architecture and the TODO.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | Write, remove and add blocks, then read the body at each time in between | The blocks, the text and the styles of each time | Pass (`PastBody.spec.ts`) |
| T2 | Read a stream whose times go back a little | It ends at the last event of the time | Pass (`PastBody.spec.ts`) |
| T3 | Move text between two text chunks, then read the body before and after | The text is in the one, then in the other | Pass (`PastBody.spec.ts`) |
| T4 | Read a time before the first event | A body without blocks | Pass (`PastBody.spec.ts`) |
| T5 | Read as an actor who may not read one text chunk; as one who may not read the document | The text chunk is missing; 404 | Pass (`PastBody.spec.ts`, `History.spec.ts` of `@/server`, `history.spec.ts` of `@/worker`) |
| T6 | Run one scenario on both servers, and read the body at the end of each entry of the history | The same bodies | Pass (the same scenario in both specs) |
| T7 | Read a stream longer than one page of events | Its state is whole | Pass (`history.spec.ts`, 1200 events) |
| T8 | Send a malformed request | 400 | Pass (`history.spec.ts`) |
| T9 | In the browser, choose an older entry, then the way back | The text of then, which cannot be edited, then that of now, which can | Pass (`history.e2e.ts`) |
| T10 | In the browser, choose an entry of the history of a section | The section alone is shown as it was; an entry of the memo masks it | Pass (`history.e2e.ts`) |
| T11 | In the browser, show a past text whose annotated characters are still there | The annotation shows, with its tooltip | Pass (`history.e2e.ts`) |
| T12 | In the browser, fail the read | The failure shows in its place, and a retry shows the body | Pass (`history.e2e.ts`) |
| T13 | In the browser, choose an entry in the detail view, then one of a section in it | Each is shown as it was, in place | Pass (`history.e2e.ts`) |
| T14 | `pnpm lint`, `pnpm test`, `pnpm test:lint-plugins`, `pnpm test:e2e` | All pass | Pass (463 unit, 59 of the lint plugin, 68 in the browser) |

## Pending Checks

None.
