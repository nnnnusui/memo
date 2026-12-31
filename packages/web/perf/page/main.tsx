import { render } from "@solidjs/web";

import type { DocumentId, ReferentId, TextChunkId, WorkspaceId } from "@/core/domain/id";
import type { Piece } from "@/core/domain/model/Piece";
import type { Step } from "@/web/notes/Annotate";
import { connectClient } from "@/web/sync/ClientSession";
import { followSession } from "@/web/sync/followSession";
import { createWorkerServer } from "@/web/sync/WorkerServer";
import { FocusProvider } from "@/web/ui/focus";
import { Id } from "@/web/ui/id";
import { KeyGuideProvider } from "@/web/ui/keyGuide";
import { LayoutPersistence } from "@/web/ui/layout";
import { NotebookView } from "@/web/ui/notebook/NotebookView";
import { SubscriptionProvider } from "@/web/ui/subscription";
import { ToastProvider } from "@/web/ui/toast/Toasts";

import { createMemoryWorker, owner, type MemoryWorker } from "../memoryWorker";
import { agentRewrite, annotating, entangle, newMemo, newWorkspace, randomFrom, sectionsOf, topicsOf, writing } from "../workload";
import "./page.css";

/** `sittings`, an hour apart, are what the text is written in, each an entry of its history. */
export type Size = {
  referents: number; relations: number; sections: number; commits: number; length: number; annotations: number; sittings: number;
};

/**
 * In milliseconds: `settled` until the page last changed or asked for something, the `longest` task, and `blocked`, the
 * time over 50 ms of every task, in which the page answers no input.
 */
export type Activity = { settled: number; longest: number; blocked: number };

/** How long nothing has to happen for the page to be settled. */
const quiet = 700;

const watchActivity = (worker: MemoryWorker) => {
  let last = performance.now();
  worker.onTraffic(() => (last = performance.now()));
  let tasks: { end: number; duration: number }[] = [];
  new MutationObserver(() => (last = performance.now())).observe(document.documentElement, {
    subtree: true, childList: true, characterData: true, attributes: true,
  });
  new PerformanceObserver((list) => {
    for (const { startTime, duration } of list.getEntries()) {
      tasks.push({ end: startTime + duration, duration });
      last = Math.max(last, startTime + duration);
    }
  }).observe({ type: "longtask" });
  return async (act: () => unknown): Promise<Activity> => {
    tasks = [];
    const began = performance.now();
    last = began;
    await act();
    while (performance.now() - last < quiet) await new Promise((resolve) => setTimeout(resolve, 50));
    const own = tasks.filter(({ end }) => end >= began);
    return {
      settled: last - began,
      longest: Math.max(0, ...own.map(({ duration }) => duration)),
      blocked: own.reduce((sum, { duration }) => sum + duration - 50, 0),
    };
  };
};

const hour = 3_600_000;

type Opened = { workspace: WorkspaceId; memo: ReferentId; document: DocumentId; chunk: TextChunkId; pieces: Piece[] };

const createMeasured = () => {
  const worker = createMemoryWorker();
  const watching = watchActivity(worker);
  const random = randomFrom(6);
  let opened: Opened;

  const store = async (size: Size): Promise<number> => {
    const { workspace, step } = newWorkspace();
    const { topics, chains } = topicsOf(workspace, size.referents);
    const { memo, document, chunk, steps } = newMemo(workspace);
    const { sittings } = size;
    const began = Date.now() - (sittings + 2) * hour;
    await worker.run([step, ...steps, ...chains.flat(), ...sectionsOf(document, size.sections)], owner, began);
    if (size.relations > 0) {
      const graph = entangle({ random, workspace, topics, relations: 5, edges: size.relations, mentions: size.relations });
      await worker.run([...graph.before.flat(), ...graph.chains.flat()], owner, began);
    }
    const text = writing({ random, chunk, commits: size.commits, length: size.length });
    const links = annotating({ random, chunk, pieces: text.pieces, topics, count: size.annotations }).flat();
    const each = Math.ceil(text.steps.length / sittings);
    for (let index = 0; index < sittings; index++) {
      await worker.run(text.steps.slice(index * each, (index + 1) * each), owner, began + (index + 1) * hour);
    }
    await worker.run(links, owner, began + sittings * hour);
    opened = { workspace, memo, document, chunk, pieces: text.pieces };
    return worker.events();
  };

  const open = () => watching(() => {
    const session = followSession(connectClient(createWorkerServer(worker.network, { user: "owner", onEnded: () => {} }), owner));
    render(() => (
      <FocusProvider>
        <KeyGuideProvider>
          <ToastProvider>
            <SubscriptionProvider session={session}>
              <LayoutPersistence storageKey="perf.layout">
                <Id id="notebook"><NotebookView session={session} workspace={opened.workspace} /></Id>
              </LayoutPersistence>
            </SubscriptionProvider>
          </ToastProvider>
        </KeyGuideProvider>
      </FocusProvider>
    ), document.getElementById("root")!);
  });

  const press = (label: string) => watching(() => {
    document.querySelector<HTMLElement>(`header [aria-label="${label}"]`)!.click();
  });

  /** The first topic of the list on the left. */
  const openTopic = () => watching(() => {
    document.querySelector<HTMLElement>("nav section[aria-label=トピック] li button")!.click();
  });

  /** Page by page, to the first entry. The button for more is not there while a page is read. */
  const readWholeHistory = () => watching(async () => {
    for (let missing = 0; missing < 50; missing++) {
      const button = document.querySelector<HTMLElement>("section[aria-label=履歴] [aria-label=以前の履歴を表示]");
      if (button) {
        button.click();
        missing = 0;
      }
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  });

  const chooseEntry = (index: number) => watching(() => {
    document.querySelectorAll<HTMLElement>("section[aria-label=履歴] ol button")[index]!.click();
  });

  const writeElsewhere = () => watching(() => {
    const [piece] = writing({ random, chunk: opened.chunk, commits: 1, length: 10 }).steps;
    return worker.run([piece!], owner);
  });

  const renameElsewhere = () => {
    const [created] = topicsOf(opened.workspace, 1, 1_000_000).chains;
    return watching(() => worker.run(created!, owner));
  };

  /** `perSecond` commands, or all of them at once without it. */
  const agent = (rounds: number, perSecond?: number) => {
    const steps: Step[] = agentRewrite({ random, ...opened, rounds });
    return watching(async () => {
      if (perSecond === undefined) return worker.run(steps, owner);
      const began = performance.now();
      for (let done = 0; done < steps.length;) {
        const due = Math.min(steps.length, Math.ceil(((performance.now() - began) / 1000) * perSecond));
        await worker.run(steps.slice(done, due), owner);
        done = due;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    });
  };

  return {
    store, open, press, openTopic, readWholeHistory, chooseEntry, writeElsewhere, renameElsewhere, agent, watching,
    elements: () => document.querySelectorAll("*").length,
  };
};

export type Measured = ReturnType<typeof createMeasured>;

declare global {
  interface Window {
    measured: Measured;
  }
}

window.measured = createMeasured();
