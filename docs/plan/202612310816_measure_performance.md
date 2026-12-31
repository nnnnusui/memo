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
5. [ ] The findings, and the plan of the improvements.
