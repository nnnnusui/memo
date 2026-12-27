import { beforeEach, describe, expect, it } from "vitest";

import type { ServerMessage } from "@/core/app/common/Connection";
import { event, resetRevisions } from "@/core/domain/readModel/eventFixture";
import { Actor } from "@/shared/core/es/Actor";

import { createQuerySide } from "./QuerySide";

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** A query side with alice subscribed to the workspace `w`, and the events that create it and make it hers. */
const setup = () => {
  const query = createQuerySide();
  const received: ServerMessage[] = [];
  query.connect(Actor.user("alice"), (message) => received.push(message)).subscribe([{ stream: "workspace:w", after: 0 }]);
  const revisions = () =>
    received.flatMap((message) => (message.kind === "events" ? message.events : [])).map(({ revision }) => revision);
  const events = {
    created: event("workspace:w", "created", { id: "w", name: "W" }),
    renamed: event("workspace:w", "renamed", { name: "X" }),
    access: event("access:a", "created", { workspace: "w", owner: "alice" }),
    assigned: event("assignment:w", "assigned", { access: "a", workspace: "w", attributes: { writes: "editor" } }),
  };
  return { query, received, revisions, ...events };
};

describe("query side", () => {
  beforeEach(resetRevisions);

  it("withholds a stream until its own copies let the actor read it, in whatever order the streams arrive", async () => {
    const t = setup();
    await t.query.receive([t.created]);
    await t.query.receive([t.assigned]);
    await settle();
    expect(t.received).toEqual([]);

    await t.query.receive([t.access]);
    await settle();
    expect(t.revisions()).toEqual([1]);
  });

  it("skips the events it holds, sent again alone or with new ones", async () => {
    const t = setup();
    await t.query.receive([t.access, t.assigned, t.created]);
    await t.query.receive([t.created]);
    await t.query.receive([t.created, t.renamed]);
    await settle();
    expect(t.revisions()).toEqual([1, 2]);
  });

  it("rejects a batch that leaves a gap without taking any of it, and takes it once the gap is filled", async () => {
    const t = setup();
    const gapped = [t.access, t.assigned, t.renamed];
    await expect(t.query.receive(gapped)).rejects.toThrow("workspace:w: expected revision 1, got 2");
    await t.query.receive([t.created]);
    await settle();
    expect(t.received).toEqual([]);

    await t.query.receive(gapped);
    await settle();
    expect(t.revisions()).toEqual([1, 2]);
  });
});
