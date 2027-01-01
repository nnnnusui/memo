# Bound the Data of the Browser Tests

## Intent

`pnpm test:e2e` is to pass in one run, however many tests there are. Its data grows with every test, and now fills the shared memory near the end of a run, so that unrelated tests fail. The server of `@/worker` is therefore replaced every few tests by one on an empty store.

## Decisions

- **What grows:** every test signs in as a new user, who stores samples of their own, in about 250 Durable Objects. That is about 22 MB a test, so 107 tests need about 2.3 GB, and the dev container has 2 GB of shared memory.
- **A new server every 8 tests:** it starts in about a second, and the data of 6 servers stays near 1 GB. The servers of the web keep nothing, and stay for the whole run.
- **Started by the Playwright worker that uses it:** it alone knows when no test is running on its server.
- **Not the disk:** a whole run on it took 4 minutes and failed a test.
- **Not more shared memory:** the limit would be met again as tests are added, and every container would have to be rebuilt.

## Out of Scope

- Making the samples of a user smaller.

## Steps

1. [x] Start the server of `@/worker` from the tests, and replace it every few tests.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | Run `pnpm test:e2e` once, and read the use of `/dev/shm` every second | Every test passes, and the use stays below 1.5 GB | Pass: 107 passed in 1.7 minutes, and the use stayed below 1.2 GB (step 1) |
| T2 | After T1, look for processes on the ports 3200–3205 and 3300–3305, and for `memo-e2e-*` in `/dev/shm` | None is left | Pass: none (step 1) |
| T3 | Run `pnpm test:e2e` with a test that fails | The next test of that Playwright worker passes on a new server, and nothing is left as in T2 | Pass (step 1) |
| T4 | Start and stop the worker of the measurements (`packages/web/perf/worker.ts`) | It answers, and its data is removed | Pass: the measurements of `serverText` ran, and nothing was left in `/dev/shm` (step 1) |

## Pending Checks

None.
