import { runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import type { AnyAggregate } from "@/shared/core/es/runtime/Aggregate";
import { DomainEvent } from "@/shared/core/es/DomainEvent";
import type { AnyEvent } from "@/shared/core/es/runtime/Event";
import { uuidv7 } from "@/shared/fn/uuidv7";
import { describeEventStore } from "@/shared/core/infra/EventStoreContract";

import { createSqliteEventStore } from "./SqliteEventStore";
import { stubOf } from "./testing";

/** In a Durable Object that no other spec uses. */
const inStorage = (spec: (storage: DurableObjectStorage) => Promise<void>) =>
  runInDurableObject(stubOf("AGGREGATE", uuidv7()), (_, state) => spec(state.storage));

const text: AnyAggregate = {
  handle: () => ({ ok: true, events: [] }),
  apply: (state: string | undefined, event) => (state ?? "") + (event.payload as string),
};

const written = (payload: string): AnyEvent => ({
  kind: "written",
  payload,
  metadata: {
    id: DomainEvent.Id.from(uuidv7()),
    timestamp: DomainEvent.Timestamp.from(0),
    causationId: "c",
    correlationId: "c",
  },
});

const open = (storage: DurableObjectStorage, stateVersion = 1) =>
  createSqliteEventStore({ storage, aggregates: { text }, stateVersion, snapshotEvery: 3 });

describeEventStore("SQLite", (spec) => inStorage((storage) => spec(open(storage))));

describe("snapshots", () => {
  const target = { kind: "text", id: "1" };
  const versions = (storage: DurableObjectStorage) => storage.sql
    .exec<{ version: number; revision: number }>("SELECT version, json ->> '$.facts.revision' AS revision FROM states").toArray();

  it("start a load, which writes the next once it applied enough events", () => inStorage(async (storage) => {
    const store = open(storage);
    await store.append("text:1", 0, [written("a"), written("b")]);
    await store.load(target);
    expect(versions(storage)).toEqual([]);
    await store.append("text:1", 2, [written("c")]);
    await store.load(target);
    expect(versions(storage)).toEqual([{ version: 1, revision: 3 }]);

    // Only what the snapshot does not hold is read from the events.
    storage.sql.exec("DELETE FROM events WHERE revision <= 3");
    await store.append("text:1", 0, []).then((result) => expect(result.ok).toBe(true));
    storage.sql.exec(
      "INSERT INTO events (stream, revision, json) VALUES ('text:1', 4, ?)",
      JSON.stringify({ ...written("d"), stream: "text:1", revision: 4 }),
    );
    expect(await store.load(target)).toMatchObject({ state: "abcd", facts: { revision: 4 } });
  }));

  it("of another version are passed over, and written again", () => inStorage(async (storage) => {
    const before = open(storage);
    await before.append("text:1", 0, ["a", "b", "c"].map(written));
    const loaded = await before.load(target);
    storage.sql.exec("UPDATE states SET json = replace(json, 'abc', 'old')");
    expect(await before.load(target)).toMatchObject({ state: "old" });

    expect(await open(storage, 2).load(target)).toEqual(loaded);
    expect(versions(storage)).toEqual([{ version: 2, revision: 3 }]);
  }));
});

describe("lanes", () => {
  const ids = (events: readonly { stream: string; revision: number }[]) => events.map(({ stream, revision }) => `${stream}@${revision}`);

  it("read the events of all streams in the order they were stored, each from its own place", () => inStorage(async (storage) => {
    const store = open(storage);
    const [one, two] = [store.lane("one"), store.lane("two")];
    await store.append("a", 0, [written("1")]);
    await store.append("b", 0, [written("2")]);
    await store.append("a", 1, [written("3")]);
    expect(ids(one.next())).toEqual(["a@1", "b@1", "a@2"]);
    one.consumed(one.next(2).at(-1)!);
    expect(ids(open(storage).lane("one").next())).toEqual(["a@2"]);
    expect(two.next()).toHaveLength(3);

    one.rewind("b", 1);
    expect(ids(one.next())).toEqual(["b@1", "a@2"]);
  }));

  it("count the failures since they last moved", () => inStorage(async (storage) => {
    const store = open(storage);
    const lane = store.lane("one");
    await store.append("a", 0, [written("1")]);
    expect([lane.failed(), lane.failed()]).toEqual([1, 2]);
    lane.consumed(lane.next()[0]!);
    expect(lane.failed()).toBe(1);
  }));

  it("end a page before it grows too long for one call", () => inStorage(async (storage) => {
    const store = open(storage);
    await store.append("a", 0, Array.from({ length: 4 }, () => written("x".repeat(1_500_000))));
    expect(store.lane("one").next()).toHaveLength(2);
    expect(store.page("a", 3)).toHaveLength(1);
    expect(ids(store.pageBefore("a", undefined))).toEqual(["a@4", "a@3"]);
    expect(ids(store.pageBefore("a", 2))).toEqual(["a@1"]);
  }));
});
