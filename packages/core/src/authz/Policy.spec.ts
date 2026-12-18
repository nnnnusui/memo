import { describe, expect, it } from "vitest";

import { Actor } from "@/shared/core/es/Actor";
import { Command, type Target } from "@/shared/core/es/runtime/Command";

import type { SectionState } from "@/core/domain/section/Section";

import { event, sampleIndex } from "./accessFixture";
import { AccessIndex } from "./AccessIndex";
import { canRead, createPolicy } from "./Policy";

/**
 * The sample tree of `sampleIndex`, where alice owns `w` and bob is a commenter who commented on `d`, the text of the
 * memo `m` (comment `c`, its details section `cs`, link `l`), with carol as annotator, dave as editor, eve with no
 * role, a topic `t` that alice created with its details section `ts`, and a section `x` in the text of the memo `o` of
 * another workspace `v` that only alice can write in, which everyone, guests included, may comment on. The guest `guest-1` commented on `e` (comment `g`, its details section `gs`). A name that starts with
 * `guest-` names a guest; `user:guest-1` is a signed-in user who happens to have the same name.
 */
const base = sampleIndex();
const guest = Actor.anonymous("guest-1");
const index = [
  event("access:w", "granted", { user: "carol", role: "annotator" }),
  event("access:w", "granted", { user: "dave", role: "editor" }),
  event("referent:t", "created", { id: "t", kind: "topic", label: "ES", parent: { kind: "workspace", id: "w" } }),
  event("workspace:v", "created", { id: "v", name: "V" }),
  event("access:v", "opened", { scope: "v", owner: "alice" }),
  event("referent:o", "created", { id: "o", kind: "memo", label: "E", parent: { kind: "workspace", id: "v" } }),
  event("document:e", "created", { id: "e", title: "E", parent: { kind: "referent", id: "o" } }),
  event("document:td", "created", { id: "td", title: "ES", parent: { kind: "referent", id: "t" } }),
  event("section:ts", "created", { id: "ts", document: "td" }),
  event("section:x", "created", { id: "x", document: "e" }),
  event("section:x", "textWritten", { piece: { id: "q", text: "CQRS" }, after: null }),
  event("access:v", "groupGranted", { group: "everyone", role: "commenter" }),
  event("access:v", "groupGranted", { group: "signedIn", role: "commenter" }),
  event("referent:g", "created", { id: "g", kind: "comment", label: "CQRS", parent: { kind: "document", id: "e" } }, guest),
  event("document:gd", "created", { id: "gd", title: "CQRS", parent: { kind: "referent", id: "g" } }, guest),
  event("section:gs", "created", { id: "gs", document: "gd" }, guest),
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
  x: {
    id: "x",
    document: "e",
    placement: [{ span: { piece: "q", start: 0, end: 4 }, state: { kind: "visible" } }],
  } as unknown as SectionState,
};

const authorize = createPolicy({
  index: () => index,
  load: async (target: Target) => sections[target.id],
});

const text = (piece = "p") => ({ kind: "text", section: "s", start: { piece, offset: 0 }, end: { piece, offset: 0 } });
const inX = { kind: "text", section: "x", start: { piece: "q", offset: 0 }, end: { piece: "q", offset: 3 } };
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
  ["carol", "section:ts", "writeText", write, "ok"],
  ["bob", "section:ts", "writeText", write, "needsRole"],
  ["dave", "document:n", "create", { id: "n", title: "N", parent: { kind: "referent", id: "m" } }, "ok"],
  ["carol", "document:n", "create", { id: "n", title: "N", parent: { kind: "referent", id: "m" } }, "needsRole"],
  ["carol", "document:n", "create", { id: "n", title: "N", parent: { kind: "referent", id: "t" } }, "ok"],
  ["dave", "document:n", "create", { id: "n", title: "N", parent: { kind: "workspace", id: "w" } }, "malformed"],
  ["dave", "referent:n", "create", { id: "n", kind: "memo", label: "N", parent: { kind: "workspace", id: "w" } }, "ok"],
  ["carol", "referent:n", "create", { id: "n", kind: "memo", label: "N", parent: { kind: "workspace", id: "w" } }, "needsRole"],
  ["carol", "referent:m", "rename", { label: "D2" }, "ok"],
  ["bob", "document:n", "create", { id: "n", title: "N", parent: { kind: "referent", id: "c" } }, "ok"],
  ["bob", "referent:n", "create", { id: "n", kind: "comment", label: "ES", parent: { kind: "document", id: "d" } }, "ok"],
  ["bob", "referent:n", "create", { id: "n", kind: "topic", label: "ES", parent: { kind: "workspace", id: "w" } }, "needsRole"],
  ["carol", "referent:n", "create", { id: "n", kind: "topic", label: "ES", parent: { kind: "workspace", id: "w" } }, "ok"],
  ["bob", "referent:c", "rename", { label: "ES?" }, "ok"],
  ["bob", "referent:t", "rename", { label: "ES?" }, "needsRole"],
  ["carol", "referent:c", "rename", { label: "ES?" }, "ok"],
  ["carol", "referent:c", "promote", { parent: { kind: "workspace", id: "w" } }, "ok"],
  ["bob", "referent:c", "promote", { parent: { kind: "workspace", id: "w" } }, "needsRole"],
  ["alice", "referent:c", "promote", { parent: { kind: "workspace", id: "v" } }, "notInScope"],
  ["carol", "referent:t", "markAsRelation", {}, "ok"],
  ["bob", "referent:t", "markAsRelation", {}, "needsRole"],
  ["carol", "referent:t", "unmarkAsRelation", {}, "ok"],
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
  ["guest-1", "workspace:u", "create", { id: "u", name: "U" }, "needsSignIn"],
  ["guest-1", "access:v", "open", { scope: "v", owner: "guest-1" }, "needsSignIn"],
  ["guest-1", "section:x", "writeText", write, "needsRole"],
  ["guest-1", "referent:n", "create", { id: "n", kind: "comment", label: "ES", parent: { kind: "document", id: "e" } }, "ok"],
  ["guest-1", "referent:n", "create", { id: "n", kind: "comment", label: "ES", parent: { kind: "document", id: "d" } }, "needsRole"],
  ["guest-1", "document:n", "create", { id: "n", title: "N", parent: { kind: "referent", id: "g" } }, "ok"],
  ["guest-2", "document:n", "create", { id: "n", title: "N", parent: { kind: "referent", id: "g" } }, "needsRole"],
  ["guest-1", "section:gs", "writeText", write, "ok"],
  ["guest-2", "section:gs", "writeText", write, "needsRole"],
  ["user:guest-1", "section:gs", "writeText", write, "needsRole"],
  ["guest-1", "link:n", "create", { id: "n", kind: "refersTo", source: inX, target: { kind: "referent", id: "g" } }, "ok"],
  ["guest-2", "link:n", "create", { id: "n", kind: "refersTo", source: inX, target: { kind: "referent", id: "g" } }, "needsRole"],
  ["eve", "referent:n", "create", { id: "n", kind: "comment", label: "ES", parent: { kind: "document", id: "e" } }, "ok"],
  ["eve", "section:x", "writeText", write, "needsRole"],
  ["alice", "access:v", "grantGroup", { group: "everyone", role: "commenter" }, "ok"],
  ["bob", "access:v", "grantGroup", { group: "everyone", role: "commenter" }, "needsRole"],
  ["alice", "access:v", "revokeGroup", { group: "signedIn" }, "ok"],
];

const actorOf = (who: string) => {
  if (who.startsWith("user:")) return Actor.user(who.slice("user:".length));
  return who.startsWith("guest-") ? Actor.anonymous(who) : Actor.user(who);
};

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
    // Workspace `v` lets everyone comment, and so read.
    expect(canRead(index, Actor.user("bob"), { kind: "section", id: "x" })).toBe(true);
    expect(canRead(index, Actor.user("eve"), { kind: "section", id: "s" })).toBe(false);
    expect(canRead(index, Actor.user("alice"), { kind: "section", id: "unknown" })).toBe(false);
    expect(canRead(index, Actor.system, { kind: "section", id: "x" })).toBe(true);
    expect(canRead(index, Actor.anonymous("guest-1"), { kind: "section", id: "x" })).toBe(true);
    expect(canRead(index, Actor.anonymous("guest-1"), { kind: "section", id: "s" })).toBe(false);
  });
});
