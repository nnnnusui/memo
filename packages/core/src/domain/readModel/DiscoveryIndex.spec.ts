import { describe, expect, it } from "vitest";

import { event } from "./eventFixture";
import { createDiscoveryIndex } from "./DiscoveryIndex";

const text = (chunk: string, piece: string) =>
  ({ kind: "text", chunk, start: { piece, offset: 0 }, end: { piece, offset: 0 } });

/**
 * The text chunk `s` writes `p`, and `t` gets part of `p` placed by a move. `l` links text of `p` to the topic `r`, `m`
 * links `r` to its details `rd`, and `n` was deleted.
 */
const sample = () => {
  const index = createDiscoveryIndex();
  for (const stored of [
    event("textChunk:s", "textWritten", { piece: { id: "p", text: "ES" }, after: null }),
    event("textChunk:t", "rangePlaced", { moveId: "x", spans: [{ piece: "p", start: 1, end: 2 }], after: null }),
    event("referent:r", "created", { id: "r", kind: "topic", label: "ES", parent: { kind: "workspace", id: "w" } }),
    event("referent:c", "created", { id: "c", kind: "comment", label: "ES", parent: { kind: "document", id: "d" } }),
    event("link:l", "created", { id: "l", kind: "refersTo", source: text("s", "p"), target: { kind: "referent", id: "r" } }),
    event("link:m", "created", {
      id: "m", kind: "tag", source: { kind: "referent", id: "r" }, target: { kind: "document", id: "rd" },
    }),
    event("link:n", "created", { id: "n", kind: "refersTo", source: text("s", "p"), target: { kind: "referent", id: "c" } }),
    event("link:n", "deleted", {}),
  ]) index.apply(stored);
  return index;
};

describe("DiscoveryIndex", () => {
  it("finds the links on a chunk by the pieces it places, wherever the piece was written", () => {
    const index = sample();
    expect(index.answer({ kind: "linksOfChunk", chunk: "s" })).toEqual(["l"]);
    expect(index.answer({ kind: "linksOfChunk", chunk: "t" })).toEqual(["l"]);
    expect(index.answer({ kind: "linksOfChunk", chunk: "unknown" })).toEqual([]);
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

  it("lists the referents of a workspace, without comments, and drops deleted ones until they are restored", () => {
    const index = sample();
    expect(index.answer({ kind: "referentsOf", workspace: "w" })).toEqual(["r"]);
    index.apply(event("referent:r", "deleted", {}));
    expect(index.answer({ kind: "referentsOf", workspace: "w" })).toEqual([]);
    index.apply(event("referent:r", "restored", {}));
    expect(index.answer({ kind: "referentsOf", workspace: "w" })).toEqual(["r"]);
  });

  it("still tells of the links that a text chunk had before they were deleted or put elsewhere", () => {
    const index = sample();
    index.apply(event("link:l", "resourced", { source: { kind: "referent", id: "r" } }));
    expect(index.answer({ kind: "linksOfChunk", chunk: "s" })).toEqual([]);
    expect(index.linksEverOf("s")).toEqual(["l", "n"]);
    expect(index.linksEverOf("unknown")).toEqual([]);
  });

  it("finds a deleted link again once it is restored", () => {
    const index = sample();
    index.apply(event("link:n", "restored", {}));
    expect(index.answer({ kind: "linksOfChunk", chunk: "s" })).toEqual(["l", "n"]);
  });

  it("lists a comment among the referents of the workspace once it is promoted to a topic", () => {
    const index = sample();
    index.apply(event("referent:c", "created", { id: "c", kind: "comment", label: "ES", parent: { kind: "document", id: "d" } }));
    expect(index.answer({ kind: "referentsOf", workspace: "w" })).toEqual(["r"]);
    index.apply(event("referent:c", "promoted", { parent: { kind: "workspace", id: "w" } }));
    expect(index.answer({ kind: "referentsOf", workspace: "w" })).toEqual(["r", "c"]);
  });

  it("lists the workspaces of a user while a role is granted, by the accesses they were created with", () => {
    const index = createDiscoveryIndex();
    const [access, tag] = ["0195f3a1-7c2e-8a10-9b3d-1f2e3d4c5b6a", "0195f3a1-7c2e-7a10-9b3d-1f2e3d4c5b6b"];
    for (const id of [access, tag]) index.apply(event(`access:${id}`, "created", { workspace: "w", owner: "ann" }));
    index.apply(event(`access:${access}`, "granted", { user: "ben", role: "viewer" }));
    expect(index.answer({ kind: "workspacesOf", user: "ann" })).toEqual([access]);
    expect(index.answer({ kind: "workspacesOf", user: "ben" })).toEqual([access]);
    index.apply(event(`access:${access}`, "revoked", { user: "ben" }));
    expect(index.answer({ kind: "workspacesOf", user: "ben" })).toEqual([]);
  });
});
