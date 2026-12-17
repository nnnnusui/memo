import { describe, expect, it } from "vitest";

import { event } from "./eventFixture";
import { createDiscoveryIndex } from "./DiscoveryIndex";

const text = (section: string, piece: string) =>
  ({ kind: "text", section, start: { piece, offset: 0 }, end: { piece, offset: 0 } });

/**
 * Section `s` writes `p`, and `t` gets part of `p` placed by a move. `l` links text of `p` to the topic `r`, `m` links
 * `r` to its details `rd`, and `n` was deleted.
 */
const sample = () => {
  const index = createDiscoveryIndex();
  for (const stored of [
    event("section:s", "textWritten", { piece: { id: "p", text: "ES" }, after: null }),
    event("section:t", "rangePlaced", { moveId: "x", spans: [{ piece: "p", start: 1, end: 2 }], after: null }),
    event("referent:r", "created", { id: "r", kind: "topic", label: "ES", parent: { kind: "workspace", id: "w" } }),
    event("referent:c", "created", { id: "c", kind: "comment", label: "ES", parent: { kind: "document", id: "d" } }),
    event("link:l", "created", { id: "l", kind: "refersTo", source: text("s", "p"), target: { kind: "referent", id: "r" } }),
    event("link:m", "created", {
      id: "m", kind: "describedBy", source: { kind: "referent", id: "r" }, target: { kind: "document", id: "rd" },
    }),
    event("link:n", "created", { id: "n", kind: "refersTo", source: text("s", "p"), target: { kind: "referent", id: "c" } }),
    event("link:n", "deleted", {}),
  ]) index.apply(stored);
  return index;
};

describe("DiscoveryIndex", () => {
  it("finds the links on a section by the pieces it places, wherever the piece was written", () => {
    const index = sample();
    expect(index.answer({ kind: "linksOfSection", section: "s" })).toEqual(["l"]);
    expect(index.answer({ kind: "linksOfSection", section: "t" })).toEqual(["l"]);
    expect(index.answer({ kind: "linksOfSection", section: "unknown" })).toEqual([]);
    expect(index.answer({ kind: "sectionsOfPiece", piece: "p" })).toEqual(["s", "t"]);
  });

  it("finds links by the referent or document at either end", () => {
    const index = sample();
    expect(index.answer({ kind: "linksFrom", id: "r" })).toEqual(["m"]);
    expect(index.answer({ kind: "linksTo", id: "r" })).toEqual(["l"]);
    expect(index.answer({ kind: "linksTo", id: "c" })).toEqual([]);
  });

  it("finds the links labeled with a relation, following relabels and deletes", () => {
    const index = sample();
    const end = (id: string) => ({ kind: "referent", id });
    index.apply(event("link:f", "created", { id: "f", kind: "relation", source: end("a"), target: end("b"), relation: "father" }));
    index.apply(event("link:g", "created", { id: "g", kind: "relation", source: end("b"), target: end("c") }));
    expect(index.answer({ kind: "linksLabeled", relation: "father" })).toEqual(["f"]);
    index.apply(event("link:g", "relabeled", { relation: "father" }));
    index.apply(event("link:f", "relabeled", {}));
    expect(index.answer({ kind: "linksLabeled", relation: "father" })).toEqual(["g"]);
    index.apply(event("link:g", "deleted", {}));
    expect(index.answer({ kind: "linksLabeled", relation: "father" })).toEqual([]);
  });

  it("lists the referents of a workspace, without comments, and drops deleted ones", () => {
    const index = sample();
    expect(index.answer({ kind: "referentsOf", workspace: "w" })).toEqual(["r"]);
    index.apply(event("referent:r", "deleted", {}));
    expect(index.answer({ kind: "referentsOf", workspace: "w" })).toEqual([]);
  });

  it("lists a comment among the referents of the workspace once it is promoted to a topic", () => {
    const index = sample();
    index.apply(event("referent:c", "created", { id: "c", kind: "comment", label: "ES", parent: { kind: "document", id: "d" } }));
    expect(index.answer({ kind: "referentsOf", workspace: "w" })).toEqual(["r"]);
    index.apply(event("referent:c", "promoted", { parent: { kind: "workspace", id: "w" } }));
    expect(index.answer({ kind: "referentsOf", workspace: "w" })).toEqual(["r", "c"]);
  });
});
