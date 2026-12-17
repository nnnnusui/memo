import { describe, expect, it } from "vitest";

import type { Target } from "@/shared/core/es/runtime/Command";

import { LocalAnswers, type Held } from "./LocalAnswers";

const section = { id: "s", document: "d", placement: [{ span: { piece: "p", start: 0, end: 2 }, state: { kind: "visible" } }] };
const text = { kind: "text", section: "s", start: { piece: "p", offset: 0 }, end: { piece: "p", offset: 1 } };
const link = (id: string, extra: object = {}): Held => ({
  target: { kind: "link", id },
  state: { id, kind: "refersTo", source: text, target: { kind: "referent", id: "r" }, deleted: false, ...extra },
});
const stateOf = (target: Target) => (target.kind === "section" && target.id === "s" ? section : undefined);

describe("LocalAnswers", () => {
  it("adds the client's own links from the text of a section after the server's answer", () => {
    const own = [link("l2"), link("l1"), link("l3", { deleted: true })];
    expect(LocalAnswers.of({ kind: "linksOfSection", section: "s" }, ["l1"], own, stateOf)).toEqual(["l1", "l2"]);
    expect(LocalAnswers.of({ kind: "linksOfSection", section: "other" }, [], own, stateOf)).toEqual([]);
  });

  it("answers links by their ends, and referents by their workspace", () => {
    const details: Held = {
      target: { kind: "link", id: "d" },
      state: { id: "d", kind: "describedBy", source: { kind: "referent", id: "r" }, target: { kind: "document", id: "x" }, deleted: false },
    };
    const referent: Held = {
      target: { kind: "referent", id: "r" },
      state: { id: "r", kind: "topic", label: "R", parent: { kind: "workspace", id: "w" }, aliases: {}, deleted: false },
    };
    expect(LocalAnswers.of({ kind: "linksFrom", id: "r" }, [], [details, referent], stateOf)).toEqual(["d"]);
    expect(LocalAnswers.of({ kind: "linksTo", id: "x" }, [], [details], stateOf)).toEqual(["d"]);
    expect(LocalAnswers.of({ kind: "referentsOf", workspace: "w" }, [], [details, referent], stateOf)).toEqual(["r"]);
    const labeled = [link("f", { relation: "father" }), link("g"), link("h", { relation: "father", deleted: true })];
    expect(LocalAnswers.of({ kind: "linksLabeled", relation: "father" }, [], labeled, stateOf)).toEqual(["f"]);
    expect(LocalAnswers.of({ kind: "sectionsOfPiece", piece: "p" }, [], [{ target: { kind: "section", id: "s" }, state: section }], stateOf))
      .toEqual(["s"]);
  });

  it("answers before the server about a stream only the client's own commands bring", () => {
    const details: Held = {
      target: { kind: "link", id: "d" },
      state: { id: "d", kind: "describedBy", source: { kind: "referent", id: "r" }, target: { kind: "document", id: "x" }, deleted: false },
    };
    const referent: Held = {
      target: { kind: "referent", id: "r" },
      state: { id: "r", kind: "comment", label: "R", parent: { kind: "workspace", id: "w" }, aliases: {}, deleted: false },
    };
    expect(LocalAnswers.of({ kind: "linksFrom", id: "r" }, undefined, [details, referent], stateOf)).toEqual(["d"]);
    expect(LocalAnswers.of({ kind: "linksFrom", id: "r" }, undefined, [details], stateOf)).toBeUndefined();
  });
});
