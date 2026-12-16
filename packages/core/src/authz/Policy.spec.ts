import { describe, expect, it } from "vitest";

import { Actor } from "@/shared/core/es/Actor";
import { Command, type Target } from "@/shared/core/es/runtime/Command";

import type { SectionState } from "@/core/domain/section/Section";

import { event, sampleIndex } from "./accessFixture";
import { AccessIndex } from "./AccessIndex";
import { canRead, createPolicy } from "./Policy";

/**
 * The sample tree of `sampleIndex`, where alice owns `w` and bob is a commenter who commented on `d` (comment `c`, its
 * details section `cs`, link `l`), with carol as annotator, dave as editor, eve with no role, a topic `t` that alice
 * created, and a section `x` in another workspace `v` that only alice can write in, which everyone may read and every
 * signed-in user may comment on. `anonymous` names the actor who is not signed in.
 */
const base = sampleIndex();
const index = [
  event("access:w", "granted", { user: "carol", role: "annotator" }),
  event("access:w", "granted", { user: "dave", role: "editor" }),
  event("referent:t", "created", { id: "t", kind: "topic", label: "ES", parent: { kind: "workspace", id: "w" } }),
  event("workspace:v", "created", { id: "v", name: "V" }),
  event("access:v", "opened", { scope: "v", owner: "alice" }),
  event("document:e", "created", { id: "e", title: "E", parent: { kind: "workspace", id: "v" } }),
  event("section:x", "created", { id: "x", document: "e" }),
  event("access:v", "groupGranted", { group: "everyone", role: "viewer" }),
  event("access:v", "groupGranted", { group: "signedIn", role: "commenter" }),
].reduce(AccessIndex.apply, base);

/** Section `s` shows `p` and keeps `r` as removed text. */
const sections: Record<string, SectionState> = {
  s: {
    id: "s",
    document: "d",
    placement: [
      { span: { piece: "p", start: 0, end: 2 }, state: { kind: "visible" } },
      { span: { piece: "r", start: 0, end: 1 }, state: { kind: "removed" } },
    ],
  } as unknown as SectionState,
};

const authorize = createPolicy({
  index: () => index,
  load: async (target: Target) => sections[target.id],
});

const text = (piece = "p") => ({ kind: "text", section: "s", start: { piece, offset: 0 }, end: { piece, offset: 0 } });
const write = { piece: { id: "n", text: "!" }, after: null };

type Case = [who: string, target: string, command: string, payload: unknown, expected: string];

const cases: Case[] = [
  ["eve", "workspace:u", "create", { id: "u", name: "U" }, "ok"],
  ["alice", "access:w", "open", { scope: "w", owner: "alice" }, "ok"],
  ["eve", "access:w", "open", { scope: "w", owner: "eve" }, "needsRole"],
  ["alice", "access:w", "open", { scope: "w", owner: "bob" }, "malformed"],
  ["alice", "access:w", "grant", { user: "eve", role: "viewer" }, "ok"],
  ["bob", "access:w", "grant", { user: "eve", role: "viewer" }, "needsRole"],
  ["dave", "section:s", "writeText", write, "ok"],
  ["carol", "section:s", "writeText", write, "needsRole"],
  ["bob", "section:s", "writeText", write, "needsRole"],
  ["bob", "section:cs", "writeText", write, "ok"],
  ["carol", "section:cs", "writeText", write, "ok"],
  ["eve", "section:cs", "writeText", write, "needsRole"],
  ["dave", "section:new", "create", { id: "new", document: "d" }, "ok"],
  ["dave", "section:new", "create", { id: "new", document: "missing" }, "unknownScope"],
  ["dave", "section:s", "beginMoveOut", { target: "x" }, "needsRole"],
  ["alice", "section:s", "beginMoveOut", { target: "x" }, "ok"],
  ["dave", "document:n", "create", { id: "n", title: "N", parent: { kind: "workspace", id: "w" } }, "ok"],
  ["bob", "document:n", "create", { id: "n", title: "N", parent: { kind: "workspace", id: "w" } }, "needsRole"],
  ["bob", "document:n", "create", { id: "n", title: "N", parent: { kind: "referent", id: "c" } }, "ok"],
  ["bob", "referent:n", "create", { id: "n", kind: "comment", label: "ES", parent: { kind: "document", id: "d" } }, "ok"],
  ["bob", "referent:n", "create", { id: "n", kind: "topic", label: "ES", parent: { kind: "workspace", id: "w" } }, "needsRole"],
  ["carol", "referent:n", "create", { id: "n", kind: "topic", label: "ES", parent: { kind: "workspace", id: "w" } }, "ok"],
  ["bob", "referent:c", "rename", { label: "ES?" }, "ok"],
  ["bob", "referent:t", "rename", { label: "ES?" }, "needsRole"],
  ["carol", "referent:c", "rename", { label: "ES?" }, "ok"],
  ["bob", "link:n", "create", { id: "n", kind: "refersTo", source: text(), target: { kind: "referent", id: "c" } }, "ok"],
  ["bob", "link:n", "create", { id: "n", kind: "refersTo", source: text(), target: { kind: "referent", id: "t" } }, "needsRole"],
  ["carol", "link:n", "create", { id: "n", kind: "refersTo", source: text(), target: { kind: "referent", id: "t" } }, "ok"],
  ["carol", "link:n", "create", { id: "n", kind: "refersTo", source: text("r"), target: { kind: "referent", id: "t" } }, "spanNotVisible"],
  ["carol", "link:n", "create", { id: "n", kind: "refersTo", target: { kind: "referent", id: "t" } }, "malformed"],
  ["bob", "link:l", "delete", {}, "ok"],
  ["bob", "link:l", "retarget", { target: { kind: "referent", id: "t" } }, "needsRole"],
  ["carol", "link:l", "delete", {}, "ok"],
  ["eve", "link:l", "delete", {}, "needsRole"],
  ["eve", "unknown:z", "do", {}, "unknownScope"],
  ["anonymous", "workspace:u", "create", { id: "u", name: "U" }, "needsSignIn"],
  ["anonymous", "access:v", "open", { scope: "v", owner: "anonymous" }, "needsSignIn"],
  ["anonymous", "section:x", "writeText", write, "needsRole"],
  ["anonymous", "referent:n", "create", { id: "n", kind: "comment", label: "ES", parent: { kind: "document", id: "e" } }, "needsRole"],
  ["eve", "referent:n", "create", { id: "n", kind: "comment", label: "ES", parent: { kind: "document", id: "e" } }, "ok"],
  ["eve", "section:x", "writeText", write, "needsRole"],
  ["alice", "access:v", "grantGroup", { group: "everyone", role: "commenter" }, "ok"],
  ["bob", "access:v", "grantGroup", { group: "everyone", role: "commenter" }, "needsRole"],
  ["alice", "access:v", "revokeGroup", { group: "signedIn" }, "ok"],
];

const actorOf = (who: string) => (who === "anonymous" ? Actor.anonymous : Actor.user(who));

describe("Policy", () => {
  it.each(cases)("%s sends %s %s: %s", async (who, stream, kind, payload, expected) => {
    const [targetKind, id] = stream.split(":") as [string, string];
    const result = await authorize({ actor: actorOf(who), target: { kind: targetKind, id }, command: Command.create(kind, payload) });
    expect(result.ok ? "ok" : result.reason.kind).toBe(expected);
  });

  it("allows any command of the system actor", async () => {
    const command = Command.create("writeText", write);
    expect(await authorize({ actor: Actor.system, target: { kind: "section", id: "x" }, command })).toEqual({ ok: true });
  });

  it("lets an actor read what they or their groups hold viewer or above on, and the system everything", () => {
    expect(canRead(index, Actor.user("bob"), { kind: "section", id: "s" })).toBe(true);
    expect(canRead(index, Actor.user("bob"), { kind: "access", id: "w" })).toBe(true);
    // Workspace `v` lets every signed-in user comment, and so read.
    expect(canRead(index, Actor.user("bob"), { kind: "section", id: "x" })).toBe(true);
    expect(canRead(index, Actor.user("eve"), { kind: "section", id: "s" })).toBe(false);
    expect(canRead(index, Actor.user("alice"), { kind: "section", id: "unknown" })).toBe(false);
    expect(canRead(index, Actor.system, { kind: "section", id: "x" })).toBe(true);
    expect(canRead(index, Actor.anonymous, { kind: "section", id: "x" })).toBe(true);
    expect(canRead(index, Actor.anonymous, { kind: "section", id: "s" })).toBe(false);
  });
});
