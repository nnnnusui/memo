# Hold the tests under load

## Intent

Let the tests tell a fault of the product from a busy computer. Run beside the browser tests, two specs failed now and then though nothing was wrong with what they test, as they give the code a fixed time and then look at what it did.

## Decisions

- **The specs of the client's session run on virtual time.** With no latency a session still goes through several timers in a row, which 20 ms of real time need not be enough for. Virtual time passes only as the timers run, so it also proves that something does *not* happen, which waiting for a condition cannot.
- **The specs on workerd wait for a condition,** as the alarm of a Durable Object is run by the platform, out of reach of virtual time. An alarm asked for by hand does not wait for one that is already running.
- **The browser tests stop the clock of the page** where they test when something shows by itself, in place of measuring it.

## Out of Scope

- The waits of no time, which let the promises in memory settle, and those of 2 ms, which set two times apart. More load does not break either.
- The waits in the browser for what must not reach another pane or the server, whose time the page does not control. Load does not fail them.
- The timeouts of the browser tests and of the specs on workerd, which remain in real time.

## Steps

1. [x] The session specs on virtual time.
2. [x] The spec of the recovering Projection DO.
3. [x] The browser tests of holding Ctrl.

## Test Cases

"Under load" means confined to two cores by `taskset`, beside eight endless loops on the same two; for the browser tests, whose servers need more, to six cores beside 24 loops. To repeat a spec in one run, give its `it` or `describe` the option `repeats`.

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | Before the change, repeat the specs of `ClientSession`, `HistoryFeed`, `Referents` and `Relations` under load | Some runs fail | 2 of 3 failed |
| T2 | Before the change, repeat "gets every event once it recovers" under load | Some runs fail | 1 of 2 failed |
| T3 | Repeat the specs of T1 and `followSession` under load | Every run passes | Pass (step 1): `ClientSession` 10 times, where 4 of the former tests failed, and the others once |
| T4 | Repeat the spec of T2 under load | Every run passes | Pass (step 2): 15 times in one run, where the former failed 6 times |
| T5 | Repeat the browser tests of holding Ctrl under load | Every run passes | Pass (step 3): 3 times each |
| T6 | Have the tooltip wait for the time that the key at a toolbar does | The browser test fails | It failed (step 3) |
| T7 | `pnpm lint`; `pnpm test`, `pnpm test:storybook` and `pnpm test:e2e` at the same time | All pass | Pass (step 3): 555 unit, 4 storybook, 97 browser tests |

## Pending Checks

None.
