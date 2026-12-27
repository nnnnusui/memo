import { describe, expect, it } from "vitest";

import { referencesOf } from "./References";

const link = { id: "l", kind: "refersTo", target: { kind: "referent", id: "r" }, deleted: false };
const text = { kind: "text", chunk: "c", start: { piece: "p", offset: 0 }, end: { piece: "q", offset: 0 } };

describe("referencesOf", () => {
  it("gives a link to its ends and its relation, until it is deleted", () => {
    const target = { kind: "link", id: "l" };
    expect(referencesOf(target, { ...link, source: text })).toEqual([
      { query: "linksOfChunk", to: "c", piece: "p" }, { query: "linksTo", to: "r" },
    ]);
    expect(referencesOf(target, { ...link, source: { kind: "referent", id: "s" }, relation: "father" })).toEqual([
      { query: "linksFrom", to: "s" }, { query: "linksTo", to: "r" }, { query: "linksLabeled", to: "father" },
    ]);
    expect(referencesOf(target, { ...link, source: text, deleted: true })).toEqual([]);
    expect(referencesOf(target, undefined)).toEqual([]);
  });

  it("gives a referent to its workspace, and a comment to none", () => {
    const target = { kind: "referent", id: "r" };
    expect(referencesOf(target, { parent: { kind: "workspace", id: "w" }, deleted: false })).toEqual([{ query: "referentsOf", to: "w" }]);
    expect(referencesOf(target, { parent: { kind: "document", id: "d" }, deleted: false })).toEqual([]);
  });
});
