# Measure the performance

## Intent

Find how much data the application withstands and what gives way first, before planning any improvement. Three places can be overloaded, so each is measured apart: the server that holds much, the client that reads much at once, and the page that draws much.

## Decisions

- **The measurements are kept in the repository,** run by `pnpm test:perf` and apart from `pnpm test`, as they take minutes and need the machine to themselves.
- **They report and do not judge.** Times depend on the machine, so a run fails only when something breaks. What is compared is how a time grows with the size, and a run before a change with one after it.
- **The server is the built worker on workerd,** as for the browser tests, asked over HTTP.
- **The page is a production build of the real notebook,** in Chromium. Its network is replaced by one in memory that answers as the worker does, so that neither storing the data nor the server is part of what is measured.
- **The data is made by the commands that the application sends,** with random choices from a fixed seed.

## Workloads

| Axis | Stands for |
| --- | --- |
| Referents in a workspace | Notes of years |
| Relations and mentions between referents | A dense map of concepts |
| Commits and characters of one text | A novel, or a text edited for long |
| Annotations on one text | A text in which every term is linked |
| Events that arrive in a burst | An AI agent that rewrites a memo while it is shown |

## Steps

1. [x] The workloads, the network in memory and the report.
2. [x] The measurements of the model and of the client session, on Node.js.
3. [x] The measurements of the server.
4. [x] The measurements of the page.
5. [x] The findings, and the plan of the improvements.

## Findings

The server and the model hold; the client gives way first, by how it asks for streams and redraws, not by how much there is to draw. Times are in milliseconds on the development machine (24 threads) and vary by about a third between runs.

### Page

Measured alone. "All three" are the repairs tried and taken back: sending the waiting requests at once, finding the characters of the marks by an index, and skipping the edit status where the client has no edits of its own.

| Case | Now | Sending at once only | All three |
| --- | --- | --- | --- |
| Open a notebook of 1,000 referents | 4,300 | 120 | 117 |
| Open a notebook of 3,000 referents | 17,485 | 212 | 207 |
| Open a memo with 300 annotations | 11,444 | 172 | 146 |
| Open a memo with 1,000 annotations | over 30,000 | 311 | 207 |
| Open the map of 50 referents, 100 relations and 100 mentions | 3,319 | 125 | 111 |
| Open the map of 200 referents, 400 relations and 400 mentions | over 30,000 | 821 | 835 |
| Open the map of 1,000 referents, 2,000 relations and 2,000 mentions | over 30,000 | 10,842 | 10,677 |
| An agent's 200 commands at once, in a large notebook | 6,171 | 383 | 174 |
| Main thread busy during 200 of them over 4 s, in a large notebook | 7,543 | 4,632 | 3,437 |
| Type and commit a character in 50,000 characters | 268 | 234 | 208 |
| Show a past body with its diff, of 50,000 characters | 207 | 168 | 178 |

The large notebook has 1,000 referents, and a text of 500 commits, 20,000 characters and 200 annotations.

| Cause | Where |
| --- | --- |
| Each request waits for a timer of its own, about 4 ms in a browser, so streams are asked for one by one and never in the requests of 50 that the connection makes | `pumpRequests` in `ClientSession` |
| Each answer then notifies every component, which computes all it shows again | `changed` in `ClientSession`, `createChangeCount` |
| Each end of each annotation is looked for through every character | `Referents.marks` |
| The status of every character is told, also without a pending or rejected command | `EditStatus.of` |
| The map is laid out again for each notice, in one task over every pair of nodes 300 times: 4,400 for 1,000 nodes | `Layout.force`, `RelationMap` |

### Server

One local worker, which runs every Durable Object on one core, so throughput says little of the deployed one.

| Case | Time |
| --- | --- |
| A command to a text, after 100 and after 2,000 commits | 4 to 5, and 15 to 22 |
| A command in a workspace of 100 and of 1,000 referents | 4 to 6 either way |
| Read 1,000 referents, 50 in a request | 350 to 470 |
| History and past body of a text of 2,000 commits and 400 annotations | 180 to 230 each |
| Until another client is sent a command to the text it shows, p95 | 13 to 17 |
| An agent that sends one command after another | 160 to 200 commands a second |

A command to a text grows with it, as the whole state is stored each time. It is no trouble at these sizes.

### Not Measured

Many sections in one memo, a history of many entries, many viewers of one text, use of memory, slower devices, and the delay between Durable Objects once deployed.
