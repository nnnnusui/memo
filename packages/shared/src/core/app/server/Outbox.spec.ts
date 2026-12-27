import { describe, expect, it } from "vitest";

import { DomainEvent } from "../../es/DomainEvent";
import type { AnyEvent, StoredEvent } from "../../es/runtime/Event";
import { createMemoryEventStore } from "../../infra/EventStore";
import { startOutbox } from "./Outbox";

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const added = (id: string): AnyEvent => ({
  kind: "added",
  payload: {},
  metadata: { id: DomainEvent.Id.from(id), timestamp: DomainEvent.Timestamp.from(0), causationId: "c", correlationId: "c" },
});

describe("outbox", () => {
  it("sends one batch at a time, in the order they were stored", async () => {
    const store = createMemoryEventStore();
    const log: string[] = [];
    startOutbox({
      feed: store,
      sink: {
        receive: async ([event]) => {
          log.push(`start ${event!.stream}`);
          await settle();
          log.push(`end ${event!.stream}`);
        },
      },
    });
    await store.append("a", 0, [added("1")]);
    await store.append("b", 0, [added("2")]);
    await settle();
    await settle();
    await settle();
    expect(log).toEqual(["start a", "end a", "start b", "end b"]);
  });

  it("sends a rejected batch again before the later ones, once the next is stored", async () => {
    const store = createMemoryEventStore();
    const received: StoredEvent[] = [];
    let failing = true;
    const outbox = startOutbox({
      feed: store,
      sink: {
        receive: async (events) => {
          if (failing) throw new Error("down");
          received.push(...events);
        },
      },
    });
    await store.append("a", 0, [added("1")]);
    await settle();
    expect(received).toEqual([]);
    expect(outbox.errors()).toHaveLength(1);

    failing = false;
    await store.append("a", 1, [added("2")]);
    await settle();
    expect(received.map((event) => event.revision)).toEqual([1, 2]);

    outbox.stop();
    await store.append("a", 2, [added("3")]);
    await settle();
    expect(received).toHaveLength(2);
  });
});
