import { describe, expect, it } from "vitest";

import { Actor } from "./Actor";
import { DomainEvent } from "./DomainEvent";
import { Facts } from "./Facts";
import type { StoredEvent } from "./runtime/Event";

const event = (revision: number, actor: Actor, at: number): StoredEvent => ({
  kind: "changed",
  payload: {},
  stream: "thing:1",
  revision,
  metadata: { id: DomainEvent.Id.from(`e${revision}`), timestamp: DomainEvent.Timestamp.from(at), actor },
});

describe("Facts", () => {
  it("are empty with no event", () => {
    expect(Facts.empty).toEqual({ revision: 0 });
  });

  it("keep the first event as created and the last as updated, the system's included", () => {
    const events = [event(1, Actor.user("a"), 10), event(2, Actor.user("b"), 20), event(3, Actor.system, 30)];
    expect(events.reduce(Facts.apply, Facts.empty)).toEqual({
      revision: 3,
      created: { actor: Actor.user("a"), at: 10 },
      updated: { actor: Actor.system, at: 30 },
    });
  });
});
