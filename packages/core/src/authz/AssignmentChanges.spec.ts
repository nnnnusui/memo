import { describe, expect, it } from "vitest";

import { Actor } from "@/shared/core/es/Actor";

import { AccessId } from "./Access";
import { accessesOf, event, id, readerOf, sampleEvents } from "./accessFixture";
import { assignmentChangesOf } from "./AssignmentChanges";

const text = (chunk: string) => ({ kind: "text", chunk, start: { piece: "p", offset: 0 }, end: { piece: "p", offset: 0 } });
const states = await accessesOf(sampleEvents());
const changesOf = (...args: Parameters<typeof event>) => assignmentChangesOf(event(...args), readerOf(states));

describe("assignmentChangesOf", () => {
  it("gives a workspace an access of its own, owned by the user who created it", async () => {
    expect(await changesOf("workspace:v", "created", { id: "v", name: "V" }, Actor.user("alice"))).toEqual([
      { target: { kind: "access", id: id("va") }, kind: "create", payload: { workspace: id("v"), owner: "alice" } },
      {
        target: { kind: "assignment", id: id("v") },
        kind: "create",
        payload: { access: id("va"), workspace: id("v"), attributes: { writes: "editor" } },
      },
    ]);
  });

  it("assigns a new ID by copying the ID it follows, with the role that writing in it needs", async () => {
    const copied = { access: id("wa"), workspace: id("w") };
    expect((await changesOf("textChunk:n", "created", { id: "n", document: "d" }))[0]).toEqual({
      target: { kind: "assignment", id: "n" }, kind: "create", payload: { ...copied, follows: id("d"), attributes: { writes: "editor" } },
    });
    expect((await changesOf("document:cd", "created", { id: "cd" }))[0]!.payload).toEqual({
      ...copied, follows: id("c"), attributes: { writes: "annotator", inComment: true },
    });
    expect((await changesOf("link:n", "created", { id: "n", source: text("s"), target: { kind: "referent", id: "c" } }))[0]!.payload)
      .toMatchObject({ follows: "s" });
  });

  it("gives a referent the attributes of its kind, and a section those of its document", async () => {
    const attributesOf = async (kind: string, parent: unknown) =>
      ((await changesOf("referent:t", "created", { id: "t", kind, parent }))[0]!.payload as { attributes: unknown }).attributes;
    expect(await attributesOf("memo", { kind: "workspace", id: "w" })).toEqual({ writes: "editor", referentKind: "memo" });
    expect(await attributesOf("topic", { kind: "workspace", id: "w" })).toEqual({ writes: "annotator", referentKind: "topic" });
    expect(await attributesOf("section", { kind: "document", id: "d" })).toEqual({ writes: "editor", referentKind: "section" });
    expect(await attributesOf("section", { kind: "document", id: "cd" })).toEqual({ writes: "annotator", referentKind: "section", inComment: true });
    expect(await attributesOf("comment", { kind: "document", id: "d" })).toEqual({ writes: "annotator", referentKind: "comment", inComment: true });
  });

  it("assigns nothing to an ID whose followed ID has no assignment", async () => {
    expect(await changesOf("textChunk:n", "created", { id: "n", document: "missing" })).toEqual([]);
    expect(await changesOf("document:n", "created", { id: "n" })).toEqual([]);
  });

  it("lets a promoted comment follow its workspace, and a link its new source, each keeping its access", async () => {
    expect(await changesOf("referent:c", "promoted", { parent: { kind: "workspace", id: "w" } })).toEqual([{
      target: { kind: "assignment", id: id("c") },
      kind: "follow",
      payload: { follows: id("w"), attributes: { writes: "annotator", referentKind: "topic", inComment: false } },
    }]);
    expect(await changesOf("link:l", "resourced", { source: { kind: "referent", id: "t" } })).toEqual([
      { target: { kind: "assignment", id: "l" }, kind: "follow", payload: { follows: id("t") } },
    ]);
  });

  it("has what moved to another document follow that, and take its access over but for one of its own", async () => {
    const moved = async (...more: Parameters<typeof event>[]) => {
      const { assignment } = await accessesOf([
        ...sampleEvents(),
        event("access:own", "created", { workspace: "w", owner: "alice" }),
        event("access:next", "created", { workspace: "w", owner: "alice" }),
        event("assignment:c", "reassigned", { access: "next", from: "wa" }),
        ...more.map((each) => event(...each)),
        event("textChunk:s", "movedAsPart", { document: "cd", from: "d" }),
      ]);
      return ["s", "l"].map((name) => assignment.get(id(name)));
    };
    const [chunk, link] = await moved();
    expect(chunk).toMatchObject({ follows: id("cd"), access: "next", attributes: { writes: "annotator", inComment: true } });
    expect(link).toMatchObject({ follows: "s", access: "next" });
    expect((await moved(["assignment:s", "reassigned", { access: "own", from: "wa" }]))[0]).toMatchObject({ follows: id("cd"), access: "own" });
  });

  it("reassigns what follows an ID with it, down to the last follower, and stops at one given another access", async () => {
    const { assignment } = await accessesOf([
      ...sampleEvents(),
      event("access:own", "created", { workspace: "w", owner: "alice" }),
      event("access:next", "created", { workspace: "w", owner: "alice" }),
      event("assignment:c", "reassigned", { access: "own", from: "wa" }),
      event("assignment:m", "reassigned", { access: "next", from: "wa" }),
    ]);
    const named = (...of: string[]) => of.map((name) => assignment.get(id(name))?.access);
    expect(named("m", "d", "s", "l")).toEqual(["next", "next", "next", "next"]);
    expect(named("c", "cd", "cs")).toEqual(["own", "own", "own"]);
    expect(named("w")).toEqual([id("wa")]);
  });

  it("catches an ID up with the one it follows, when that was reassigned while the ID was assigned", async () => {
    const overtaken = await accessesOf(sampleEvents());
    const document = overtaken.assignment.get(id("d"))!;
    overtaken.assignment.set(id("d"), { ...document, access: AccessId.from("next") });
    const changes = (...args: Parameters<typeof event>) => assignmentChangesOf(event(...args), readerOf(overtaken));
    const caughtUp = [{ target: { kind: "assignment", id: "s" }, kind: "assign", payload: { access: "next", from: id("wa") } }];
    const assigned = overtaken.assignment.get("s")!;
    expect(await changes("assignment:s", "assigned", assigned, Actor.system)).toEqual(caughtUp);
    expect(await changes("assignment:s", "reassigned", { access: "wa", from: "old" }, Actor.system)).toEqual(caughtUp);
    // What an owner assigns is meant to differ from the ID it follows.
    expect(await changes("assignment:s", "reassigned", { access: "wa", from: "old" }, Actor.user("alice"))).toEqual([]);
  });

  it("changes nothing for events that tell access nothing", async () => {
    expect(await changesOf("textChunk:s", "rangeRemoved", { spans: [] })).toEqual([]);
  });
});
