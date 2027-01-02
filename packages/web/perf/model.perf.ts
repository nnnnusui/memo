import { afterAll, describe, it } from "vitest";

import { aggregates } from "@/core/app/common/aggregates";
import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import { PieceId } from "@/core/domain/id";
import type { LinkState } from "@/core/domain/model/Link";
import type { Piece } from "@/core/domain/model/Piece";
import { PastBody } from "@/core/domain/readModel/PastBody";
import { RelationGraph } from "@/core/domain/readModel/RelationGraph";
import { Replica } from "@/shared/core/app/client/Replica";
import { Command, type Target } from "@/shared/core/es/runtime/Command";
import { Layout } from "@/web/graph/Layout";
import { Referents, type Views } from "@/web/notes/Referents";
import { Relations } from "@/web/notes/Relations";
import { connectClient } from "@/web/sync/ClientSession";
import { createWorkerServer } from "@/web/sync/WorkerServer";
import { EditStatus } from "@/web/text/EditStatus";
import { TextDiff } from "@/web/text/TextDiff";

import { createMemoryWorker, owner, type MemoryWorker } from "./memoryWorker";
import { createReport, time, timeAsync } from "./report";
import { annotating, entangle, newMemo, newWorkspace, randomFrom, textOf, topicsOf, writing } from "./workload";

const report = createReport("model");
afterAll(report.save);

const viewsOf = (worker: MemoryWorker): Views => {
  const pieces = new Map<string, string>();
  return {
    view: (target) => {
      const held = worker.stream(target);
      if (target.kind === "textChunk") for (const [id, text] of Object.entries(held?.pieces ?? {})) pieces.set(id, text);
      return held?.state;
    },
    pieceText: (id) => pieces.get(id),
  };
};

const linksIn = (worker: MemoryWorker, ids: Iterable<string>): LinkState[] =>
  [...ids].map((id) => worker.stream({ kind: "link", id })!.state as LinkState);

const linkIdsOf = (chains: readonly (readonly { target: Target }[])[]) =>
  chains.flat().flatMap(({ target }) => (target.kind === "link" ? [target.id] : []));

describe("a text", () => {
  for (const [commits, length, annotations] of [
    [100, 10_000, 100], [1000, 10_000, 100], [4000, 40_000, 100], [1000, 100_000, 100], [1000, 40_000, 1000], [1000, 40_000, 4000],
  ] as const) {
    it(`of ${commits} commits, ${length} characters and ${annotations} annotations`, async () => {
      const random = randomFrom(1);
      const worker = createMemoryWorker();
      const { workspace, step } = newWorkspace();
      const { topics, chains } = topicsOf(workspace, 50);
      const { chunk, steps } = newMemo(workspace);
      const text = writing({ random, chunk, commits, length });
      const links = annotating({ random, chunk, pieces: text.pieces, topics, count: annotations });
      await worker.run([step, ...chains.flat(), ...steps, ...text.steps, ...links.flat()], owner);

      const target = { kind: "textChunk", id: chunk };
      const { state, events, pieces } = worker.stream(target)!;
      const size = `commits=${commits} chars=${length} links=${annotations}`;
      const views = viewsOf(worker);
      const { placement } = state as TextChunkState;
      const chars = Referents.chars(views, chunk);
      const states = linksIn(worker, linkIdsOf(links));
      const piece: Piece = { id: PieceId.generate(), text: "a" };
      const write = Command.create("writeText", { piece, after: { piece: text.pieces.at(-1)!.id, offset: 4 } });
      const replica = { ...Replica.empty, confirmed: state, revision: events.length };
      const layers = Replica.layers(aggregates.textChunk!, Replica.submit(replica, write));

      report.add("ranges of the placement", size, { count: placement.length });
      report.add("fold every event", size, { ms: time(() => events.reduce<unknown>((s, event) => aggregates.textChunk!.apply(s, event), undefined)) });
      report.add("predict one command", size, { ms: time(() => Replica.view(aggregates.textChunk!, Replica.submit(replica, write))) });
      report.add("characters shown", size, { ms: time(() => Referents.chars(views, chunk)) });
      report.add("marks of the annotations", size, { ms: time(() => Referents.marks(states, placement, chars)) });
      report.add("status of the edits", size, {
        ms: time(() => EditStatus.of({ layers, chars, pieceText: views.pieceText, rejectionOf: () => undefined })),
      });
      const before = PastBody.stateOf({ target, events: events.slice(0, events.length / 2), at: Infinity, textOf: (id) => pieces[id] });
      const past = (before.state as TextChunkState).placement;
      report.add("diff with the text half way", size, { ms: time(() => TextDiff.of({ before: past, after: placement, pieceText: views.pieceText })) });
    });
  }
});

describe("a graph of relations", () => {
  for (const [count, edges] of [[100, 200], [300, 600], [1000, 2000], [1000, 8000]] as const) {
    it(`of ${count} referents and ${edges} relations, with as many mentions`, async () => {
      const worker = createMemoryWorker();
      const { workspace, step } = newWorkspace();
      const { topics, chains } = topicsOf(workspace, count);
      const graph = entangle({ random: randomFrom(2), workspace, topics, relations: 10, edges, mentions: edges });
      await worker.run([step, ...chains.flat(), ...graph.before.flat(), ...graph.chains.flat()], owner);

      const size = `referents=${count} edges=${edges}`;
      const sources = Relations.sourcesOf(viewsOf(worker), linksIn(worker, linkIdsOf(graph.chains)));
      report.add("edges, stated and derived", size, { ms: time(() => RelationGraph.edges(sources)) });
      report.add("mentions", size, { ms: time(() => RelationGraph.mentions(sources)) });
      const drawn = [...RelationGraph.edges(sources), ...RelationGraph.mentions(sources)];
      const nodes = RelationGraph.nodesOf(drawn);
      report.add("layout by force", size, {
        ms: time(() => Layout.force(nodes, drawn.map(({ subject, object }) => ({ from: subject, to: object })))),
      });
    });
  }
});

describe("a client session", () => {
  for (const count of [300, 1000, 3000]) {
    it(`that shows ${count} referents and one text`, async () => {
      const worker = createMemoryWorker();
      const { workspace, step } = newWorkspace();
      const { topics, chains } = topicsOf(workspace, count);
      const { chunk, steps } = newMemo(workspace);
      const piece: Piece = { id: PieceId.generate(), text: textOf(1000) };
      const write = { target: { kind: "textChunk", id: chunk }, kind: "writeText", payload: { piece, after: null } };
      await worker.run([step, ...chains.flat(), ...steps, write], owner);

      const session = connectClient(createWorkerServer(worker.network, { user: "owner", onEnded: () => {} }), owner);
      const size = `referents=${count}`;
      const targets: Target[] = [...topics.map(({ id }) => ({ kind: "referent", id })), { kind: "textChunk", id: chunk }];
      let notices = 0;
      session.subscribe(() => (notices += 1));
      const read = await timeAsync(() => new Promise<void>((resolve) => {
        const stop = session.subscribe(() => {
          if (!targets.every((target) => session.view(target) !== undefined)) return;
          stop();
          resolve();
        });
        for (const target of targets) session.retain(target);
      }));
      report.add("read all of them", size, { ms: read, notices });

      const query = { kind: "referentsOf", workspace } as const;
      session.watch(query);
      while (session.answer(query) === undefined) await new Promise((resolve) => setTimeout(resolve, 1));
      report.add("one answer of a query", size, { ms: time(() => session.answer(query)) });
      report.add("the state of every referent", size, { ms: time(() => topics.map(({ id }) => session.view({ kind: "referent", id }))) });
      session.disconnect();
    });
  }
});
