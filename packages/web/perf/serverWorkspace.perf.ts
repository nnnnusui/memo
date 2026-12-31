import { afterAll, beforeAll, it } from "vitest";

import { Command } from "@/shared/core/es/runtime/Command";
import { connectClient } from "@/web/sync/ClientSession";

import { owner } from "./memoryWorker";
import { createReport, percentile, timeAsync } from "./report";
import { startWorker, type RunningWorker } from "./worker";
import { agentRewrite, entangle, newMemo, newWorkspace, randomFrom, topicsOf, writing } from "./workload";

const report = createReport("serverWorkspace");
let worker: RunningWorker;
beforeAll(async () => (worker = await startWorker(3391)));
afterAll(async () => {
  report.save();
  await worker?.stop();
});

/** Every topic by itself, `size` in a request, as a client would ask that sent them all together. */
const subscribeAll = async (topics: readonly string[], size = 50) => {
  const connection = crypto.randomUUID();
  let bytes = 0;
  const ms = await timeAsync(() => Promise.all(Array.from({ length: Math.ceil(topics.length / size) }, async (_, index) => {
    const answer = await worker.ask("/read", { connection, topics: topics.slice(index * size, (index + 1) * size) }, 1);
    bytes += answer.bytes;
  })));
  return { ms, kB: bytes / 1000 };
};

for (const count of [100, 1000]) {
  it(`holds a workspace of ${count} referents, tied by twice as many links`, async () => {
    const random = randomFrom(4);
    const size = `referents=${count} links=${count * 2}`;
    const { workspace, step } = newWorkspace();
    await worker.run([step]);
    const { topics, chains } = topicsOf(workspace, count);
    let commands: number[] = [];
    const stored = await timeAsync(async () => (commands = await worker.runAll(chains)));
    report.add("store the referents, 16 at once", size, { perSecond: (commands.length / stored) * 1000, p95Ms: percentile(commands, 0.95) });
    const graph = entangle({ random, workspace, topics, relations: 5, edges: count, mentions: count });
    await worker.runAll(graph.before);
    const linked = await timeAsync(async () => (commands = await worker.runAll(graph.chains)));
    report.add("store the links, 16 at once", size, { perSecond: (commands.length / linked) * 1000, p95Ms: percentile(commands, 0.95) });

    const alone = await worker.runAll(topicsOf(workspace, 10, count).chains, 1);
    report.add("one command, alone", size, { p50Ms: percentile(alone, 0.5), p95Ms: percentile(alone, 0.95) });

    const listed = await worker.ask("/read", { connection: crypto.randomUUID(), topics: [`referentsOf:${workspace}`] });
    report.add("list the referents", size, { ms: listed.ms, kB: listed.bytes / 1000 });
    const ids = topics.map(({ id }) => id);
    report.add("read the referents, 50 in a request", size, await subscribeAll(ids.map((id) => `referent:${id}`)));
    report.add("read the referents, 1 in a request", size, await subscribeAll(ids.map((id) => `referent:${id}`), 1));
    report.add("ask what links to each", size, await subscribeAll(ids.map((id) => `linksTo:${id}`)));
  });
}

it("passes on what an agent writes to a client that shows it", async () => {
  const random = randomFrom(5);
  const { workspace, step } = newWorkspace();
  const { document, chunk, steps } = newMemo(workspace);
  await worker.run([step, ...steps]);
  const text = writing({ random, chunk, commits: 50, length: 2000 });
  await worker.run(text.steps);

  const session = connectClient(worker.server, owner);
  session.retain({ kind: "textChunk", id: chunk });
  const sent = new Map<string, number>();
  const delays: number[] = [];
  session.onArrival(({ events }) => {
    for (const { metadata } of events) {
      const began = sent.get(metadata.causationId!);
      if (began !== undefined) delays.push(performance.now() - began);
    }
  });
  while (session.view({ kind: "textChunk", id: chunk }) === undefined) await new Promise((resolve) => setTimeout(resolve, 5));

  const rewrite = agentRewrite({ random, workspace, document, chunk, pieces: text.pieces, rounds: 20 });
  const all = await timeAsync(async () => {
    for (const { target, kind, payload } of rewrite) {
      const command = Command.create(kind, payload);
      sent.set(command.metadata.id, performance.now());
      const result = await worker.server.dispatch(target, command, owner);
      if (!result.ok) throw new Error(JSON.stringify(result.error));
    }
  });
  await new Promise((resolve) => setTimeout(resolve, 500));
  session.disconnect();
  report.add("an agent's commands, one after another", `commands=${rewrite.length}`, { perSecond: (rewrite.length / all) * 1000 });
  report.add("until the text shows a command", `commands=${rewrite.length}`, { arrived: delays.length, p50Ms: percentile(delays, 0.5), p95Ms: percentile(delays, 0.95) });
});
