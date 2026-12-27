import { test as base } from "@playwright/test";

import { portsOf } from "./servers";

/** How long a page that is opened first may take to show: it stores its samples before that. */
export const samplesStored = { timeout: 30_000 };

/** Playwright's `test`, whose pages open on the servers of the tests that run one after another with it. */
export const test = base.extend({
  // IPv4 on purpose, as the servers listen there.
  // oxlint-disable-next-line no-empty-pattern
  baseURL: async ({}, use, { parallelIndex }) => use(`http://127.0.0.1:${portsOf(parallelIndex).web}`),
});
