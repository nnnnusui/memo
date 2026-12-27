import { describe, expect, it } from "vitest";

import { Command } from "@/shared/core/es/runtime/Command";
import type { AnyAggregate } from "@/shared/core/es/runtime/Aggregate";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import { Layers } from "./Layers";
import { Replica } from "./Replica";

/** A set of words: `add` adds one that is not there, `remove` removes one that is. */
const words: AnyAggregate = {
  handle: (state: readonly string[] | undefined, command) => {
    const word = (command.payload as { word: string }).word;
    const list = state ?? [];
    if (command.kind === "add") return list.includes(word) ? { ok: false, error: "present" } : { ok: true, events: [{ kind: "added", payload: { word } }] };
    return list.includes(word) ? { ok: true, events: [{ kind: "removed", payload: { word } }] } : { ok: false, error: "absent" };
  },
  apply: (state: readonly string[] | undefined, event) => {
    const word = (event.payload as { word: string }).word;
    const list = state ?? [];
    return event.kind === "added" ? [...list, word] : list.filter((it) => it !== word);
  },
};

const stored = (revision: number, word: string): StoredEvent => ({
  kind: "added",
  payload: { word },
  stream: "words:w",
  revision,
  metadata: { id: `e${revision}`, timestamp: 0 },
} as unknown as StoredEvent);

describe("Replica layers", () => {
  const confirmed = Replica.receive(words, Replica.empty, [stored(1, "a"), stored(2, "b")]);
  const write = Command.create("add", { word: "c" });
  const removal = Command.create("remove", { word: "a" });
  const replica = Replica.reject(Replica.submit(Replica.submit(confirmed, write), removal), removal.metadata.id);

  it("keeps a rejected command apart from the view, on a layer of its own", () => {
    expect(replica.rejected).toEqual([removal]);
    expect(Replica.view(words, replica)).toEqual(["a", "b", "c"]);
    const layers = Replica.layers(words, replica);
    expect(layers.map((layer) => [layer.state, layer.source?.layer])).toEqual([
      [["a", "b"], undefined],
      [["a", "b", "c"], "pending"],
      [["b", "c"], "rejected"],
    ]);
  });

  it("keeps the rejected commands when events arrive, and drops one that is discarded", () => {
    const later = Replica.receive(words, replica, [stored(3, "d")]);
    expect(later.rejected).toEqual([removal]);
    expect(Replica.discard(later, removal.metadata.id).rejected).toEqual([]);
  });

  it("tells which layer brought or removed each part, and where a state first exists", () => {
    const layers = Replica.layers(words, replica);
    const parts = Layers.partsOf(layers, (state) => state as string[]);
    expect(parts.get("b")).toEqual({ added: undefined, removed: undefined });
    expect(parts.get("c")).toEqual({ added: { layer: "pending", command: write.metadata.id }, removed: undefined });
    expect(parts.get("a")).toEqual({ added: undefined, removed: { layer: "rejected", command: removal.metadata.id } });
    expect(Layers.originOf(layers)).toEqual({ source: undefined });
    expect(Layers.originOf(layers, (state) => (state as string[]).includes("c"))?.source?.layer).toBe("pending");
    expect(Layers.originOf(layers, (state) => (state as string[]).includes("z"))).toBeUndefined();
  });
});

describe("a replica that takes a state in place of events", () => {
  const write = Command.create("add", { word: "c" });
  const later = Command.create("add", { word: "d" });
  const replica = Replica.submit(Replica.submit(Replica.receive(words, Replica.empty, [stored(1, "a")]), write), later);

  it("goes on from its revision, without the commands it holds", () => {
    const adopted = Replica.adopt(replica, { state: ["a", "b", "c"], revision: 3, commands: [write.metadata.id] });
    expect(adopted).toMatchObject({ confirmed: ["a", "b", "c"], revision: 3, pending: [later] });
    expect(Replica.receive(words, adopted, [stored(3, "c"), stored(4, "e")]).confirmed).toEqual(["a", "b", "c", "e"]);
    expect(Replica.confirm(adopted, later.metadata.id).pending).toEqual([]);
  });

  it("passes over an older state than its own", () => {
    const newer = Replica.receive(words, replica, [stored(2, "b")]);
    expect(Replica.adopt(newer, { state: ["a"], revision: 1, commands: [] })).toBe(newer);
  });
});
