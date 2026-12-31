# Improve the performance of the client

## Intent

Have a large notebook open at once, and what an AI agent writes in a burst show without a stutter. The [measurements](202612310816_done_measure_performance.md#findings) put nearly all of the time in the client, so the server stays as it is.

## Targets

Of `pnpm test:perf page`, on the machine of the findings.

| Case | Before | Target | After |
| --- | --- | --- | --- |
| Open a notebook of 3,000 referents | 17,485 ms | 500 ms | 195 ms |
| Open a memo with 1,000 annotations | over 30,000 ms | 500 ms | 267 ms |
| An agent's 200 commands over 4 s, in a large notebook | main thread always busy | busy under a quarter of the time, no task over 50 ms | **busy 43% of the time**, no task over 50 ms |
| Open the map of 200 referents and 400 relations | over 30,000 ms | 500 ms | 170 ms |
| Open the map of 1,000 referents and 2,000 relations | over 30,000 ms | no task over 50 ms while it is laid out | none, in 1,365 ms |

The one target missed is that of the agent. More than half of what is left is the browser breaking the text of 20,000 characters into lines again, about 21 ms for each of the 40 commands to it, which neither joining the notices of a frame nor following streams takes away.

## Decisions

- **What waits to be sent leaves together, after one wait.** The order and the imitated latency stay as they are.
- **Notices are joined up to the next frame,** for what arrives from the server. The client's own commands show at once, as typing must not wait.
- **A component follows the streams it shows,** in place of every change of the session, once joining the notices is not enough for the target.
- **The map is laid out only when its nodes or edges change,** and away from the main thread or in slices. It shows what it has until then.
- **No delay is put on the history,** as a past body of 50,000 characters shows in about 0.2 s.

## Steps

Each is measured before and after, and is a commit of its own.

1. [x] Send the waiting requests at once in `ClientSession`. The largest gain by far, for one line.
2. [x] Find characters by their IDs through an index in `Referents.marks`, and in the other loops over `VisibleText.indexOf`.
3. [x] Skip `EditStatus.of` where no command is pending or rejected.
4. [x] Join the notices of what arrives, and measure whether components have to follow streams of their own.
5. [x] Keep the layout of the map while the graph is the same, look up stated edges by an index in `RelationGraph`, and lay out off the main thread.
6. [x] Add the cases not measured yet that may give way next: many sections, and a history of many entries.

### Found by the New Cases

| Case | Time |
| --- | --- |
| Open a memo of 100 and of 300 sections | 463 ms and 999 ms, with a task of 160 ms and of 344 ms |
| Read a history of 300 and of 1,000 entries to its first, 20 at a time | 261 ms and 2,976 ms |

## Left for Later

- Reaching the target of the agent, by waiting longer than a frame between two redraws that each take long, or by the splitting below.
- Drawing the sections of a memo over several frames, once memos of hundreds of them are in use.
- Splitting a long text chunk, or drawing only the part in view: 50,000 characters take about 0.2 s for a commit, over the few tens of thousands that the [requirements](../requirements.md#requirements) ask for.
- Storing less than the whole state for each command to a text.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | `pnpm test:perf page` after each step | The targets, once every step is done | All but that of the agent |
| T2 | `pnpm lint`, `pnpm test`, `pnpm test:storybook` and `pnpm test:e2e` | All pass | Pass. A spec of `@/worker` on an alarm, untouched here, failed once with all four run at the same time, and passed the 6 runs after it |
| T3 | Specs: many streams retained at once are asked for in requests of 50, in order, and wait while offline | Pass | Pass |
| T4 | Type while an agent's commands arrive | The draft, the caret and the selection stay | Pass, once the caret was fixed, which was off by what arrived during a draft before this plan too |
