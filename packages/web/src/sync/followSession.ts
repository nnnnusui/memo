import { createSignal, getObserver, runWithOwner } from "solid-js";

import { streamOf } from "@/shared/core/es/runtime/Command";

import { Part, type ClientSession } from "./ClientSession";

/**
 * As `session`, but a memo or an effect that reads from it runs again once what it read has changed, and only then.
 * @example
 *   const session = followSession(connectClient(server, actor));
 *   const memo = createMemo(() => session.view({ kind: "referent", id: props.memo }));
 */
export const followSession = (session: ClientSession): ClientSession => {
  const counts = new Map<Part, { read: () => number; add: () => void }>();
  const follow = (...parts: readonly Part[]) => {
    if (!getObserver()) return;
    for (const part of parts) {
      let count = counts.get(part);
      if (!count) {
        // Of no owner, as it outlives the computation that reads it first.
        const [read, set] = runWithOwner(null, () => createSignal(0));
        count = { read, add: () => set((n) => n + 1) };
        counts.set(part, count);
      }
      count.read();
    }
  };
  session.subscribe((changed) => {
    for (const part of changed) counts.get(part)?.add();
  });

  const following = <Args extends unknown[], Result>(read: (...args: Args) => Result, partsOf: (...args: Args) => readonly Part[]) =>
    (...args: Args): Result => {
      follow(...partsOf(...args));
      return read(...args);
    };
  const status = () => [Part.status];
  return {
    ...session,
    view: following(session.view, (target) => [streamOf(target)]),
    known: following(session.known, (target) => [streamOf(target)]),
    confirmed: following(session.confirmed, (target) => [streamOf(target)]),
    read: following(session.read, (target) => [streamOf(target)]),
    layers: following(session.layers, (target) => [streamOf(target)]),
    originOf: following(session.originOf, (target) => [streamOf(target)]),
    pieceText: following(session.pieceText, (id) => [Part.piece(id)]),
    answer: following(session.answer, (query) => [
      Part.answer(query), Part.own,
      // Whether a link of the client's own is on a chunk depends on the text of the chunk.
      ...(query.kind === "linksOfChunk" ? [streamOf({ kind: "textChunk", id: query.chunk })] : []),
    ]),
    answerOrigin: following(session.answerOrigin, (query) => [Part.answer(query), Part.own]),
    subscribed: following(session.subscribed, () => [Part.subscribed]),
    pendingCount: following(session.pendingCount, status),
    rejections: following(session.rejections, status),
    rejectionOf: following(session.rejectionOf, status),
    statusOf: following(session.statusOf, status),
    failedReads: following(session.failedReads, status),
    online: following(session.online, status),
    latency: following(session.latency, status),
  };
};
