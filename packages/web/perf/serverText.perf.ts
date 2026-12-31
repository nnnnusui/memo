import { afterAll, beforeAll, it } from "vitest";

import { createReport, percentile } from "./report";
import { startWorker, type RunningWorker } from "./worker";
import { annotating, newMemo, newWorkspace, randomFrom, topicsOf, writing } from "./workload";

const report = createReport("serverText");
let worker: RunningWorker;
beforeAll(async () => (worker = await startWorker(3390)));
afterAll(async () => {
  report.save();
  await worker?.stop();
});

/** What the time of the whole is made of, in shares of the commands from the first to the last. */
const growth = (times: readonly number[]) => {
  const tenth = Math.ceil(times.length / 10);
  return { firstMs: percentile(times.slice(0, tenth), 0.5), lastMs: percentile(times.slice(-tenth), 0.5), p95Ms: percentile(times, 0.95) };
};

for (const [commits, annotations] of [[100, 20], [500, 100], [2000, 400]] as const) {
  it(`holds a text of ${commits} commits with ${annotations} annotations`, async () => {
    const random = randomFrom(3);
    const size = `commits=${commits} links=${annotations}`;
    const { workspace, step } = newWorkspace();
    const { topics, chains } = topicsOf(workspace, 10);
    const { document, chunk, steps } = newMemo(workspace);
    await worker.run([step, ...steps]);
    await worker.runAll(chains);

    const text = writing({ random, chunk, commits, length: commits * 10 });
    report.add("a command to the text", size, growth(await worker.run(text.steps)));
    const linked = await worker.runAll(annotating({ random, chunk, pieces: text.pieces, topics, count: annotations }), 4);
    report.add("an annotation on it, 4 at once", size, growth(linked));

    const connection = crypto.randomUUID();
    const read = await worker.ask("/read", { connection, topics: [`textChunk:${chunk}`] });
    report.add("read the text", size, { ms: read.ms, kB: read.bytes / 1000 });
    for (const limit of [20, 100]) {
      const history = await worker.ask("/history", { document, limit });
      report.add(`history, ${limit} entries`, size, { ms: history.ms, kB: history.bytes / 1000, entries: history.answer.entries.length });
    }
    const past = await worker.ask("/history/body", { document, at: Date.now() });
    report.add("a past body", size, { ms: past.ms, kB: past.bytes / 1000 });
  });
}
