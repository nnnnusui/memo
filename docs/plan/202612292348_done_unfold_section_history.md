# Unfold the sections in a history

## Intent

Let a section that is masked in a past body be unfolded, with its history in the same list, show the present as a row of
that list, and keep the list up to date while it is open. This opens up what
[Show a body as it was](202612292205_done_show_past_body.md) left masked.

## Decisions

- **The list holds the histories of one or more bodies,** each entry still being of one body. Entries of two bodies are
  put in the order of time but never joined, so unfolding a section changes no entry that was there.
- **The client puts them together.** Each history is read by its own pages, as it is now. Entries older than the end of
  what was read of another history wait until that is read further, so that nothing appears in between later.
- **A section is unfolded by pressing it in a past body,** which adds its history to the list and shows it as of the
  same time. The button for the history of a section in the present adds it to the list too, in place of the history
  that was open.
- **Every body whose history is in the list shows as of the chosen time,** and the others stay masked, or in the present
  where they are not in a past body. Only the body of the chosen entry has its changes marked, as the entry tells of
  those alone.
- **Closing the history of the memo closes the list,** and hiding a section takes only its own out.
- **The first row is the present,** which is what shows while no entry is chosen.
- **New entries are made from the events that the client is subscribed to,** by the rule by which the server joins
  them. The list retains the streams of its bodies while it is open, which the present body does anyway, so an edit
  costs no request.
- **The list is read again only when events were missed,** as after a reconnect or for a text chunk that was already
  written to when the client learned of it. Which revisions a page covers is told by its entries and its cursor.
- **A chosen entry that grows is no longer the chosen one.** The past body stays as it was read, and pressing the entry
  again shows it with what was added.

## Steps

1. [x] Add an event to the entries of a history by the rule that joins them, and tell what a page covers.
2. [x] Let the client session tell what arrives, and keep a history up to date with it.
3. [x] Put the histories of several bodies in one list.
4. [x] The list with the present first, sections unfolded in the past body, and the detail view.
5. [x] The glossary, the architecture, the requirements and the TODO.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | Read a history at any point of a scenario, then add the rest event by event | The same entries as reading it at the end | Pass (step 1, `History.spec.ts`) |
| T2 | With a list open, edit as this client and as another | The entries appear without a request | Pass (step 2, `HistoryFeed.spec.ts`) |
| T3 | Go offline, edit elsewhere, and come back; add a text block elsewhere | The list has all of it | Pass (step 2, `HistoryFeed.spec.ts`) |
| T4 | Put two histories together, one of them read further than the other | In the order of time, up to where both are read | Pass (step 3, `mergeHistories.spec.ts`) |
| T5 | In the browser, unfold a section in a past memo, choose one of its entries, and hide it | Its entries and its body come and go; only the body of the entry is marked | Pass (step 4, `history.e2e.ts`) |
| T6 | In the browser, press the row of the present | The present shows, and can be edited | Pass (step 4, `history.e2e.ts`) |
| T7 | In the browser, edit while the list is open | A new entry shows, or the last one grows, without `POST /history` | Pass (step 4, `history.e2e.ts`). A text block that is new to the client may cost one request, as its state comes in place of its events |
| T8 | In the detail view, unfold a section | As in the memo | Pass (step 4, `history.e2e.ts`) |
| T9 | `pnpm lint`, `pnpm test`, `pnpm test:lint-plugins`, `pnpm test:e2e` | All pass | Pass (step 5): 487 unit, 59 plugin and 70 browser tests. `gets every event once it recovers` of `durableObjects.spec.ts`, which this leaves alone, ran out of time once beside the browser tests, and passed without them |

## Pending Checks

None.
