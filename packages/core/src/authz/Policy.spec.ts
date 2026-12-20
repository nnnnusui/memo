import { describe, expect, it } from "vitest";

import { Actor } from "@/shared/core/es/Actor";
import { Command, type Target } from "@/shared/core/es/runtime/Command";

import type { TextChunkState } from "@/core/domain/textChunk/TextChunk";

import { event, sampleIndex } from "./accessFixture";
import { AccessIndex } from "./AccessIndex";
import { canRead, createPolicy } from "./Policy";

/**
 * The sample tree of `sampleIndex`, where alice owns `w` and bob is a commenter who commented on `d`, the text of the
 * memo `m` (comment `c`, its details text chunk `cs`, link `l`), with carol as annotator, dave as editor, eve with no
 * role, a topic `t` that alice created with its details text chunk `ts`, and a text chunk `x` in the text of the memo
 * `o` of another workspace `v` that only alice can write in, which everyone, guests included, may comment on. The
 * guest `guest-1` commented on `e` (comment `g`, its details text chunk `gs`). The section `sec` belongs to `d`, with
 * the text chunk `ss` in its body `sd`, and `tsec` to the details of `t`, with `tss` in `tsd`. The referents `mn`,
 * `tn`, `cn` and `gn`, a memo, a topic, bob's comment and the guest's, name the document `n` as their details, which
 * is not created yet. Only alice can read the workspace `z` and its topic `zr`. A name that starts with `guest-` names
 * a guest; `user:guest-1` is a signed-in user who happens to have the same name.
 */
const base = sampleIndex();
const guest = Actor.anonymous("guest-1");
const bob = Actor.user("bob");
const inW = { kind: "workspace", id: "w" };
const index = [
  event("access:w", "granted", { user: "carol", role: "annotator" }),
  event("access:w", "granted", { user: "dave", role: "editor" }),
  event("referent:t", "created", { id: "t", kind: "topic", label: "ES", parent: inW, details: "td" }),
  event("workspace:v", "created", { id: "v", name: "V" }),
  event("access:v", "opened", { scope: "v", owner: "alice" }),
  event("referent:o", "created", { id: "o", kind: "memo", label: "E", parent: { kind: "workspace", id: "v" }, details: "e" }),
  event("document:e", "created", { id: "e", parent: { kind: "referent", id: "o" } }),
  event("document:td", "created", { id: "td", parent: { kind: "referent", id: "t" } }),
  event("textChunk:ts", "created", { id: "ts", document: "td" }),
  event("textChunk:x", "created", { id: "x", document: "e" }),
  event("textChunk:x", "textWritten", { piece: { id: "q", text: "CQRS" }, after: null }),
  event("access:v", "groupGranted", { group: "everyone", role: "commenter" }),
  event("access:v", "groupGranted", { group: "signedIn", role: "commenter" }),
  event("referent:g", "created", {
    id: "g", kind: "comment", label: "CQRS", parent: { kind: "document", id: "e" }, details: "gd",
  }, guest),
  event("document:gd", "created", { id: "gd", parent: { kind: "referent", id: "g" } }, guest),
  event("textChunk:gs", "created", { id: "gs", document: "gd" }, guest),
  event("referent:sec", "created", { id: "sec", kind: "section", parent: { kind: "document", id: "d" }, details: "sd" }),
  event("document:sd", "created", { id: "sd", parent: { kind: "referent", id: "sec" } }),
  event("textChunk:ss", "created", { id: "ss", document: "sd" }),
  event("referent:tsec", "created", { id: "tsec", kind: "section", parent: { kind: "document", id: "td" }, details: "tsd" }),
  event("document:tsd", "created", { id: "tsd", parent: { kind: "referent", id: "tsec" } }),
  event("textChunk:tss", "created", { id: "tss", document: "tsd" }),
  event("referent:mn", "created", { id: "mn", kind: "memo", parent: inW, details: "n" }),
  event("referent:tn", "created", { id: "tn", kind: "topic", label: "N", parent: inW, details: "n" }),
  event("referent:cn", "created", { id: "cn", kind: "comment", label: "N", parent: { kind: "document", id: "d" }, details: "n" }, bob),
  event("referent:gn", "created", { id: "gn", kind: "comment", label: "N", parent: { kind: "document", id: "e" }, details: "n" }, guest),
  event("workspace:z", "created", { id: "z", name: "Z" }),
  event("access:z", "opened", { scope: "z", owner: "alice" }),
  event("referent:zr", "created", { id: "zr", kind: "topic", label: "Z", parent: { kind: "workspace", id: "z" } }),
].reduce(AccessIndex.apply, base);

/** Text chunk `s` shows `p` and keeps `r` as removed text. */
const chunks: Record<string, TextChunkState> = {
  s: {
    id: "s",
    document: "d",
    placement: [
      { span: { piece: "p", start: 0, end: 2 }, state: { kind: "visible" } },
      { span: { piece: "r", start: 0, end: 1 }, state: { kind: "removed" } },
    ],
  } as unknown as TextChunkState,
  x: {
    id: "x",
    document: "e",
    placement: [{ span: { piece: "q", start: 0, end: 4 }, state: { kind: "visible" } }],
  } as unknown as TextChunkState,
};

const authorize = createPolicy({
  index: () => index,
  load: async (target: Target) => chunks[target.id],
});

const text = (piece = "p") => ({ kind: "text", chunk: "s", start: { piece, offset: 0 }, end: { piece, offset: 0 } });
const inX = { kind: "text", chunk: "x", start: { piece: "q", offset: 0 }, end: { piece: "q", offset: 3 } };
const write = { piece: { id: "n", text: "!" }, after: null };
const details = (referent: string) => ({ id: "n", parent: { kind: "referent", id: referent } });
const block = (content: Record<string, string>) => ({ block: { id: "b", ...content }, after: null });

type Case = [who: string, target: string, command: string, payload: unknown, expected: string];

const cases: Case[] = [
  ["eve", "workspace:u", "create", { id: "u", name: "U" }, "ok"],
  ["alice", "access:w", "open", { scope: "w", owner: "alice" }, "ok"],
  ["eve", "access:w", "open", { scope: "w", owner: "eve" }, "needsRole"],
  ["alice", "access:w", "open", { scope: "w", owner: "bob" }, "malformed"],
  ["alice", "access:w", "grant", { user: "eve", role: "viewer" }, "ok"],
  ["bob", "access:w", "grant", { user: "eve", role: "viewer" }, "needsRole"],
  ["dave", "textChunk:s", "writeText", write, "ok"],
  ["carol", "textChunk:s", "writeText", write, "needsRole"],
  ["bob", "textChunk:s", "writeText", write, "needsRole"],
  ["bob", "textChunk:cs", "writeText", write, "ok"],
  ["carol", "textChunk:cs", "writeText", write, "ok"],
  ["eve", "textChunk:cs", "writeText", write, "needsRole"],
  ["dave", "textChunk:new", "create", { id: "new", document: "d" }, "ok"],
  ["dave", "textChunk:new", "create", { id: "new", document: "missing" }, "unknownScope"],
  ["dave", "textChunk:s", "beginMoveOut", { target: "x" }, "needsRole"],
  ["alice", "textChunk:s", "beginMoveOut", { target: "x" }, "ok"],
  ["carol", "textChunk:ts", "writeText", write, "ok"],
  ["bob", "textChunk:ts", "writeText", write, "needsRole"],
  ["dave", "document:n", "create", details("mn"), "ok"],
  ["carol", "document:n", "create", details("mn"), "needsRole"],
  ["carol", "document:n", "create", details("tn"), "ok"],
  ["dave", "document:n", "create", details("m"), "notDetails"],
  ["dave", "document:n", "create", { id: "n", parent: inW }, "malformed"],
  ["dave", "document:d", "addBlock", block({ kind: "text", chunk: "s" }), "ok"],
  ["carol", "document:d", "addBlock", block({ kind: "text", chunk: "s" }), "needsRole"],
  ["dave", "document:d", "addBlock", block({ kind: "text", chunk: "x" }), "notInScope"],
  ["dave", "document:d", "addBlock", block({ kind: "embed", referent: "t" }), "ok"],
  ["dave", "document:d", "addBlock", block({ kind: "embed", referent: "zr" }), "needsRole"],
  ["dave", "document:d", "addBlock", { block: { id: "b", kind: "embed" }, after: null }, "malformed"],
  ["dave", "document:d", "removeBlock", { block: "b" }, "ok"],
  ["carol", "document:td", "styleBlock", { block: "b", style: "h" }, "ok"],
  ["dave", "referent:n", "create", { id: "n", kind: "section", parent: { kind: "document", id: "d" }, details: "nd" }, "ok"],
  ["carol", "referent:n", "create", { id: "n", kind: "section", parent: { kind: "document", id: "d" } }, "needsRole"],
  ["carol", "referent:n", "create", { id: "n", kind: "section", parent: { kind: "document", id: "td" } }, "ok"],
  ["dave", "referent:n", "create", { id: "n", kind: "section", parent: inW }, "malformed"],
  ["dave", "referent:n", "create", { id: "n", kind: "memo", parent: inW, details: "d" }, "detailsTaken"],
  ["dave", "textChunk:ss", "writeText", write, "ok"],
  ["carol", "textChunk:ss", "writeText", write, "needsRole"],
  ["carol", "textChunk:tss", "writeText", write, "ok"],
  ["bob", "textChunk:tss", "writeText", write, "needsRole"],
  ["dave", "referent:sec", "rename", { label: "S" }, "ok"],
  ["carol", "referent:sec", "rename", { label: "S" }, "needsRole"],
  ["carol", "referent:tsec", "delete", {}, "ok"],
  ["carol", "referent:t", "describe", { details: "n9" }, "ok"],
  ["carol", "referent:t", "describe", { details: "d" }, "detailsTaken"],
  ["carol", "referent:t", "describe", {}, "malformed"],
  ["bob", "referent:t", "describe", { details: "n9" }, "needsRole"],
  ["dave", "referent:n", "create", { id: "n", kind: "memo", parent: inW }, "ok"],
  ["carol", "referent:n", "create", { id: "n", kind: "memo", parent: inW }, "needsRole"],
  ["carol", "referent:m", "rename", { label: "D2" }, "ok"],
  ["bob", "document:n", "create", details("cn"), "ok"],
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
  ["guest-1", "textChunk:x", "writeText", write, "needsRole"],
  ["guest-1", "referent:n", "create", { id: "n", kind: "comment", label: "ES", parent: { kind: "document", id: "e" } }, "ok"],
  ["guest-1", "referent:n", "create", { id: "n", kind: "comment", label: "ES", parent: { kind: "document", id: "d" } }, "needsRole"],
  ["guest-1", "document:n", "create", details("gn"), "ok"],
  ["guest-2", "document:n", "create", details("gn"), "needsRole"],
  ["guest-1", "textChunk:gs", "writeText", write, "ok"],
  ["guest-2", "textChunk:gs", "writeText", write, "needsRole"],
  ["user:guest-1", "textChunk:gs", "writeText", write, "needsRole"],
  ["guest-1", "link:n", "create", { id: "n", kind: "refersTo", source: inX, target: { kind: "referent", id: "g" } }, "ok"],
  ["guest-2", "link:n", "create", { id: "n", kind: "refersTo", source: inX, target: { kind: "referent", id: "g" } }, "needsRole"],
  ["eve", "referent:n", "create", { id: "n", kind: "comment", label: "ES", parent: { kind: "document", id: "e" } }, "ok"],
  ["eve", "textChunk:x", "writeText", write, "needsRole"],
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
    expect(await authorize({ actor: Actor.system, target: { kind: "textChunk", id: "x" }, command })).toEqual({ ok: true });
  });

  it("lets an actor read what they or their groups hold viewer or above on, and the system everything", () => {
    expect(canRead(index, Actor.user("bob"), { kind: "textChunk", id: "s" })).toBe(true);
    expect(canRead(index, Actor.user("bob"), { kind: "access", id: "w" })).toBe(true);
    // Workspace `v` lets everyone comment, and so read.
    expect(canRead(index, Actor.user("bob"), { kind: "textChunk", id: "x" })).toBe(true);
    expect(canRead(index, Actor.user("eve"), { kind: "textChunk", id: "s" })).toBe(false);
    expect(canRead(index, Actor.user("alice"), { kind: "textChunk", id: "unknown" })).toBe(false);
    expect(canRead(index, Actor.system, { kind: "textChunk", id: "x" })).toBe(true);
    expect(canRead(index, Actor.anonymous("guest-1"), { kind: "textChunk", id: "x" })).toBe(true);
    expect(canRead(index, Actor.anonymous("guest-1"), { kind: "textChunk", id: "s" })).toBe(false);
  });
});
