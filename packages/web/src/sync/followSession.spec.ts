import { createMemo, createRoot, flush } from "solid-js";
import { describe, expect, it } from "vitest";

import { startLocalServer } from "@/server/LocalServer";
import type { ReferentState } from "@/core/domain/model/Referent";
import { Actor } from "@/shared/core/es/Actor";

import { connectClient } from "./ClientSession";
import { followSession } from "./followSession";

const settle = (ms = 20) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const setup = () => {
  const session = followSession(connectClient(startLocalServer(), Actor.user("A"), { grace: 0 }));
  session.setOnline(false);
  const topic = (id: string) => session.submit({ kind: "referent", id }, "create", {
    id, kind: "topic", label: id, parent: { kind: "workspace", id: "w" },
  });
  /** The results so far of a memo that reads `read`. */
  const resultsOf = <T>(read: () => T): T[] => {
    const results: T[] = [];
    createRoot(() => {
      const memo = createMemo(() => {
        const result = read();
        results.push(result);
        return result;
      });
      memo();
    });
    return results;
  };
  return { session, topic, resultsOf };
};

describe("followSession", () => {
  it("runs a memo again once the stream it read changes, and not for another stream", () => {
    const { session, topic, resultsOf } = setup();
    const labels = resultsOf(() => (session.view({ kind: "referent", id: "a" }) as ReferentState | undefined)?.label);
    topic("b");
    flush();
    expect(labels).toEqual([undefined]);
    topic("a");
    flush();
    expect(labels).toEqual([undefined, "a"]);
  });

  it("runs a memo of the answer of a query again for a stream of the client's own", async () => {
    const { session, topic, resultsOf } = setup();
    session.setOnline(true);
    const query = { kind: "referentsOf", workspace: "w" } as const;
    session.watch(query);
    await settle();
    const answers = resultsOf(() => session.answer(query));
    session.setOnline(false);
    topic("a");
    flush();
    expect(answers.at(-1)).toEqual(["a"]);
  });

  it("runs a memo of what is pending again as a command is sent", () => {
    const { session, topic, resultsOf } = setup();
    const counts = resultsOf(() => session.pendingCount());
    topic("a");
    flush();
    expect(counts).toEqual([0, 1]);
  });
});
