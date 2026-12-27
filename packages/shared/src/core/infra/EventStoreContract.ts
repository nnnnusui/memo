import { describe, expect, it } from "vitest";

import { DomainEvent } from "../es/DomainEvent";
import type { AnyEvent } from "../es/runtime/Event";

import type { EventStore } from "./EventStore";

const added = (id: string, idempotencyKey?: string): AnyEvent => ({
  kind: "added",
  payload: { text: `${id} 😀` },
  metadata: {
    id: DomainEvent.Id.from(id),
    timestamp: DomainEvent.Timestamp.from(0),
    causationId: "c",
    correlationId: "c",
    ...(idempotencyKey === undefined ? {} : { idempotencyKey }),
  },
});

/**
 * The specs every event store meets. `run` gives each one an empty store.
 * @example
 *   describeEventStore("memory", (spec) => spec(createMemoryEventStore()));
 */
export const describeEventStore = (name: string, run: (spec: (store: EventStore) => Promise<void>) => Promise<void>): void => {
  describe(`event store: ${name}`, () => {
    it("reads what was appended, with its stream and revision, each stream apart", () => run(async (store) => {
      expect(await store.append("s:1", 0, [added("a"), added("b")])).toEqual({ ok: true, revision: 2 });
      expect(await store.append("s:1", 2, [added("c")])).toEqual({ ok: true, revision: 3 });
      expect(await store.append("s:2", 0, [added("d")])).toEqual({ ok: true, revision: 1 });
      expect(await store.read("s:1")).toEqual([
        { ...added("a"), stream: "s:1", revision: 1 },
        { ...added("b"), stream: "s:1", revision: 2 },
        { ...added("c"), stream: "s:1", revision: 3 },
      ]);
      expect((await store.read("s:1", 2)).map((event) => event.metadata.id)).toEqual(["c"]);
      expect(await store.read("s:3")).toEqual([]);
    }));

    it("refuses an append at another revision, and stores none of it", () => run(async (store) => {
      await store.append("s:1", 0, [added("a")]);
      for (const revision of [0, 2]) {
        expect(await store.append("s:1", revision, [added("b")])).toEqual({ ok: false, error: { kind: "revisionConflict", actual: 1 } });
      }
      expect(await store.read("s:1")).toHaveLength(1);
    }));

    it("takes one of the appends made at once at one revision", () => run(async (store) => {
      const results = await Promise.all([store.append("s:1", 0, [added("a")]), store.append("s:1", 0, [added("b")])]);
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(await store.read("s:1")).toHaveLength(1);
    }));

    it("finds the events of an idempotency key in one stream", () => run(async (store) => {
      await store.append("s:1", 0, [added("a", "k"), added("b", "k"), added("c"), added("d", "l")]);
      await store.append("s:2", 0, [added("e", "k")]);
      expect((await store.findByKey("s:1", "k")).map((event) => event.metadata.id)).toEqual(["a", "b"]);
      expect(await store.findByKey("s:1", "m")).toEqual([]);
    }));
  });
};
