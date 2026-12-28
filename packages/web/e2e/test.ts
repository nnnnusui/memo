import { test as base } from "@playwright/test";

import { portsOf } from "./servers";

/** A page that is opened first stores its samples before it shows. */
export const samplesStored = { timeout: 30_000 };

/** The pages open on the servers of the tests that run one after another with this one. */
export const test = base.extend({
  // IPv4 on purpose, as the servers listen there.
  // oxlint-disable-next-line no-empty-pattern
  baseURL: async ({}, use, { parallelIndex }) => use(`http://127.0.0.1:${portsOf(parallelIndex).web}`),
});
