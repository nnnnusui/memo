import { describe, expect, it } from "vitest";

import { Actor } from "@/shared/core/es/Actor";

import { event, id } from "./accessFixture";
import { accessChangesOf } from "./AccessChanges";

const text = (chunk: string) => ({ kind: "text", chunk, start: { piece: "p", offset: 0 }, end: { piece: "p", offset: 0 } });

describe("accessChangesOf", () => {
  it("attaches a workspace as a root and opens it with the user who created it as owner", () => {
    expect(accessChangesOf(event("workspace:w", "created", { id: "w", name: "W" }, Actor.user("alice")))).toEqual([
      { scope: "w", kind: "attach", payload: { scope: "w", kind: "workspace" } },
      { scope: "w", kind: "open", payload: { scope: "w", owner: "alice" } },
    ]);
  });

  it("attaches a text chunk to its document, and a document to the referent whose details it is, by its ID alone", () => {
    expect(accessChangesOf(event("textChunk:s", "created", { id: "s", document: "d" }))).toEqual([
      { scope: "s", kind: "attach", payload: { scope: "s", kind: "textChunk", parent: id("d") } },
    ]);
    expect(accessChangesOf(event("document:d", "created", { id: "d" }))[0]!.payload).toMatchObject({ parent: id("m") });
    expect(accessChangesOf(event("document:n", "created", { id: "n" }))[0]!.payload).not.toHaveProperty("parent");
  });

  it("attaches a referent to its parent with its kind, and moves a promoted comment to its workspace as a topic", () => {
    expect(accessChangesOf(event("referent:c", "created", {
      id: "c", kind: "comment", label: "ES", parent: { kind: "document", id: "d" },
    }))[0]!.payload).toMatchObject({ kind: "referent", parent: id("d"), attributes: { referentKind: "comment" } });
    expect(accessChangesOf(event("referent:c", "promoted", { parent: { kind: "workspace", id: "w" } }))).toEqual([
      { scope: id("c"), kind: "reparent", payload: { parent: "w", attributes: { referentKind: "topic" } } },
    ]);
  });

  it("attaches a link to the scope of its source, and moves it when its source changes", () => {
    expect(accessChangesOf(event("link:l", "created", { id: "l", source: text("s"), target: { kind: "referent", id: "c" } }))[0]!.payload)
      .toMatchObject({ kind: "link", parent: "s" });
    expect(accessChangesOf(event("link:l", "resourced", { source: { kind: "referent", id: "t" } }))).toEqual([
      { scope: "l", kind: "reparent", payload: { parent: id("t") } },
    ]);
  });

  it("changes nothing for events that tell access nothing", () => {
    expect(accessChangesOf(event("textChunk:s", "rangeRemoved", { from: {}, to: {} }))).toEqual([]);
  });
});
