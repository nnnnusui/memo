import { beforeEach, describe, expect, it } from "vitest";

import { Actor } from "@/shared/core/es/Actor";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import { DocumentId } from "../id";
import { event, resetRevisions, uuidOf } from "./eventFixture";
import { History, type HistoryCursor, type HistoryEntry } from "./History";

const [alice, bob] = [Actor.user("alice"), Actor.user("bob")];
const document = `document:${uuidOf("d")}`;
const chunkOf = (name: string) => `textChunk:${uuidOf(name)}`;

const linkOf = (name: string) => `link:${uuidOf(name)}`;

/** Reads two events at a time. The times given are in minutes. */
const setup = () => {
  const events: StoredEvent[] = [];
  const hidden = new Set<string>();
  const links = new Map<string, string[]>();
  const add = (stream: string, kind: string, payload: unknown, at: number, actor = alice) => {
    events.push(event(stream, kind, payload, actor, at * 60_000));
  };
  const history = (limit = 100, before?: HistoryCursor) => History.page({
    document: DocumentId.from(uuidOf("d")), before, limit,
    read: async (stream, revision = Infinity) => (hidden.has(stream) ? [] : events)
      .filter((each) => each.stream === stream && each.revision < revision).reverse().slice(0, 2),
    linksEverOf: async (chunk) => links.get(chunk) ?? [],
  });
  return {
    events, hidden, history,
    /** `kind` is that of an event of a link on `chunk`. */
    annotate: (chunk: string, link: string, kind: "created" | "deleted", at: number, actor?: Actor) => {
      links.set(uuidOf(chunk), [...new Set([...links.get(uuidOf(chunk)) ?? [], uuidOf(link)])]);
      add(linkOf(link), kind, {}, at, actor);
    },
    write: (chunk: string, at: number, actor?: Actor) => add(chunkOf(chunk), "textWritten", {}, at, actor),
    addText: (chunk: string, at: number) =>
      add(document, "blockAdded", { block: { id: uuidOf(`block ${chunk}`), kind: "text", chunk: uuidOf(chunk) }, after: null }, at),
    moveText: (chunk: string, way: "in" | "out", at: number) => {
      const [id, held] = [uuidOf(`block ${chunk}`), { kind: "text", chunk: uuidOf(chunk) }];
      if (way === "out") return add(document, "blockMovedOut", { block: id, content: held, to: uuidOf("other") }, at);
      add(document, "blockMovedIn", { block: { id, ...held }, after: null, from: uuidOf("other") }, at);
      add(chunkOf(chunk), "movedAsPart", { document: uuidOf("d"), from: uuidOf("other") }, at, Actor.system);
    },
    removeText: (chunk: string, at: number) => add(document, "blockRemoved", { block: uuidOf(`block ${chunk}`) }, at),
  };
};

/** Such as `alice 1-2`, by the minutes. */
const briefly = (entries: readonly HistoryEntry[]) =>
  entries.map(({ actor, began, ended }) => `${actor?.kind === "user" ? actor.id : "-"} ${began / 60_000}-${ended / 60_000}`);

describe("the history of a body", () => {
  beforeEach(resetRevisions);

  it("joins the changes of one actor over all the streams, until a pause or another actor", async () => {
    const t = setup();
    t.addText("a", 0);
    t.write("a", 1);
    t.write("a", 11);
    t.write("a", 22);
    t.write("a", 23, bob);
    const { entries, next } = await t.history();
    expect(briefly(entries)).toEqual(["bob 23-23", "alice 22-22", "alice 0-11"]);
    expect(entries[2]!.changes).toEqual([
      { stream: chunkOf("a"), from: 1, to: 2 },
      { stream: document, from: 1, to: 1 },
    ]);
    expect(next).toBeUndefined();
  });

  it("has a text chunk and its annotations only for as long as the document has it", async () => {
    const t = setup();
    t.addText("own", 0);
    for (const at of [20, 60, 100, 140]) {
      t.write("a", at);
      t.annotate("a", `link ${at}`, "created", at);
      if (at === 20) t.moveText("a", "in", 40);
      if (at === 60) t.moveText("a", "out", 80);
      if (at === 100) t.moveText("a", "in", 120);
    }
    const changes = (await t.history()).entries.map(({ began, changes: all }) => [began / 60_000, all.map(({ stream }) => stream)]);
    expect(changes).toEqual([
      [140, [linkOf("link 140"), chunkOf("a")]],
      [120, [document]],
      [80, [document]],
      [60, [linkOf("link 60"), chunkOf("a")]],
      [40, [document]],
      [0, [document]],
    ].map(([at, streams]) => [at, expect.arrayContaining(streams as string[])]));
    expect(changes.map(([, streams]) => (streams as string[]).length)).toEqual([2, 1, 1, 2, 1, 1]);
  });

  it("gives entries that do not overlap when two actors edit by turns", async () => {
    const t = setup();
    t.addText("a", 0);
    t.addText("b", 0);
    t.write("a", 1);
    t.write("b", 2, bob);
    t.write("a", 3);
    t.write("b", 4, bob);
    expect(briefly((await t.history()).entries)).toEqual(["bob 4-4", "alice 3-3", "bob 2-2", "alice 0-1"]);
  });

  it("joins an event of the system to the change before it, and leaves one after a pause to nobody", async () => {
    const t = setup();
    t.addText("a", 0);
    t.write("a", 1, Actor.system);
    t.write("a", 2, bob);
    t.write("a", 3, Actor.system);
    t.write("a", 4);
    t.write("a", 30, Actor.system);
    expect(briefly((await t.history()).entries)).toEqual(["- 30-30", "alice 4-4", "bob 2-3", "alice 0-1"]);
  });

  it("gives the same entries page by page as at once, without those added in between", async () => {
    const t = setup();
    t.addText("a", 0);
    t.addText("b", 1);
    t.addText("quiet", 2);
    t.write("quiet", 3);
    for (let at = 4; at < 30; at++) t.write(at % 3 === 0 ? "a" : "b", at, [alice, alice, bob, Actor.system][at % 4]);
    const whole = (await t.history()).entries;

    const paged: HistoryEntry[] = [];
    let page = await t.history(2);
    for (;;) {
      paged.push(...page.entries);
      if (!page.next) break;
      t.write("a", 40);
      t.addText(`later ${paged.length}`, 40);
      t.write(`later ${paged.length}`, 40);
      page = await t.history(2, page.next);
    }
    expect(paged).toEqual(whole);
    expect(whole.length).toBeGreaterThan(4);
  });

  it("keeps the changes of a text chunk that was taken out, and leaves out one that cannot be read", async () => {
    const t = setup();
    t.addText("a", 0);
    t.write("a", 1);
    t.removeText("a", 2);
    t.addText("b", 3);
    t.write("b", 4);
    t.hidden.add(chunkOf("b"));
    const [entry] = (await t.history()).entries;
    expect(entry!.changes).toEqual([
      { stream: document, from: 1, to: 3 },
      { stream: chunkOf("a"), from: 1, to: 1 },
    ]);
  });

  it("has the changes of the links on its texts, but of those that cannot be read", async () => {
    const t = setup();
    t.addText("a", 0);
    t.addText("b", 0);
    t.annotate("a", "l", "created", 30);
    t.annotate("b", "l", "deleted", 60, bob);
    t.annotate("a", "hidden", "created", 90);
    t.hidden.add(linkOf("hidden"));
    const first = await t.history(1);
    expect(first.entries.map(({ changes }) => changes)).toEqual([[{ stream: linkOf("l"), from: 2, to: 2 }]]);
    const rest = await t.history(10, first.next);
    expect(briefly(rest.entries)).toEqual(["alice 30-30", "alice 0-0"]);
    expect(rest.entries[0]!.changes).toEqual([{ stream: linkOf("l"), from: 1, to: 1 }]);
  });

  it("is the same when it is read at any point and the later events are added one by one", async () => {
    const t = setup();
    t.addText("a", 0);
    t.addText("b", 1);
    for (let at = 2; at < 60; at += at % 7 === 0 ? 13 : 1) {
      t.write(at % 3 === 0 ? "a" : "b", at, [alice, alice, bob, Actor.system][at % 4]);
    }
    const whole = (await t.history()).entries;
    const all = [...t.events];
    for (let read = 0; read <= all.length; read++) {
      t.events.splice(0, Infinity, ...all.slice(0, read));
      let { entries } = await t.history();
      for (const event of all.slice(read)) entries = History.extend(entries, event)!;
      expect(entries).toEqual(whole);
    }
  });

  it("is to be read again for an event of someone else that is not the latest", async () => {
    const t = setup();
    t.addText("a", 0);
    t.write("a", 5);
    const [first, second] = t.events.splice(-2);
    const latest = History.extend([], second!)!;
    expect(History.extend(latest, { ...first!, metadata: { ...first!.metadata, actor: bob } })).toBeUndefined();
  });

  it("tells the latest revision that a page covers of each stream, also of one with no event in it", async () => {
    const t = setup();
    t.addText("a", 0);
    t.addText("quiet", 1);
    t.write("quiet", 2);
    t.write("quiet", 3);
    for (const at of [20, 40]) t.write("a", at);
    const page = await t.history(1);
    expect(page.entries).toHaveLength(1);
    expect(Object.fromEntries(History.covered(page))).toEqual({ [document]: 2, [chunkOf("a")]: 2, [chunkOf("quiet")]: 2 });
    expect(History.covered(await t.history())).toEqual(History.covered(page));
  });
});
