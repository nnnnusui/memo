import { describe, expect, it } from "vitest";

import { Actor } from "@/shared/core/es/Actor";
import { Command } from "@/shared/core/es/runtime/Command";

import { event, id, loaderOf, resolve, sampleEvents } from "./accessFixture";
import { canRead, createPolicy } from "./Policy";

/**
 * The sample of `sampleEvents`, with more actors: alice owns `w`, bob is a commenter, carol an annotator, dave an
 * editor, and eve has no role.
 *
 * - Bob commented on `d`, the text of the memo `m`: the comment `c`, its details text chunk `cs`, the link `l`.
 * - Alice created the topic `t`, with its details text chunk `ts`.
 * - The section `sec` belongs to `d`, with the text chunk `ss` in its body `sd`, and `tsec` to the details of `t`, with
 *   `tss` in `tsd`.
 * - `mn`, `tn`, `cn` and `gn`, a memo, a topic, bob's comment and the guest's, have no details yet: theirs would be
 *   `mnd`, `tnd`, `cnd` and `gnd`. `zzd` would be the details of `zz`, which does not exist.
 * - In the workspace `v`, only alice writes and everyone may comment: `x` is a text chunk in the text of its memo `o`,
 *   and the guest `guest-1` commented on `e`, by the comment `g` with its details text chunk `gs`.
 * - Only alice can read the workspace `z` and its topic `zr`.
 *
 * Names stand for IDs, as `resolve` gives them. `guest-1` names a guest, and `user:guest-1` a signed-in user of the
 * same name.
 * An outcome of `domain` is a command passed on to the rule of its aggregate.
 */
const base = sampleEvents();
const guest = Actor.anonymous("guest-1");
const bob = Actor.user("bob");
const inW = { kind: "workspace", id: "w" };
const load = await loaderOf([...base,
  event("access:wa", "granted", { user: "carol", role: "annotator" }),
  event("access:wa", "granted", { user: "dave", role: "editor" }),
  event("referent:t", "created", { id: "t", kind: "topic", label: "ES", parent: inW }),
  event("workspace:v", "created", { id: "v", name: "V" }),
  event("referent:o", "created", { id: "o", kind: "memo", label: "E", parent: { kind: "workspace", id: "v" } }),
  event("document:e", "created", { id: "e" }),
  event("document:td", "created", { id: "td" }),
  event("textChunk:ts", "created", { id: "ts", document: "td" }),
  event("textChunk:x", "created", { id: "x", document: "e" }),
  event("textChunk:x", "textWritten", { piece: { id: "q", text: "CQRS" }, after: null }),
  event("access:va", "groupGranted", { group: "everyone", role: "commenter" }),
  event("access:va", "groupGranted", { group: "signedIn", role: "commenter" }),
  event("referent:g", "created", {
    id: "g", kind: "comment", label: "CQRS", parent: { kind: "document", id: "e" },
  }, guest),
  event("document:gd", "created", { id: "gd" }, guest),
  event("textChunk:gs", "created", { id: "gs", document: "gd" }, guest),
  event("referent:sec", "created", { id: "sec", kind: "section", parent: { kind: "document", id: "d" } }),
  event("document:sd", "created", { id: "sd" }),
  event("textChunk:ss", "created", { id: "ss", document: "sd" }),
  event("referent:tsec", "created", { id: "tsec", kind: "section", parent: { kind: "document", id: "td" } }),
  event("document:tsd", "created", { id: "tsd" }),
  event("textChunk:tss", "created", { id: "tss", document: "tsd" }),
  event("referent:mn", "created", { id: "mn", kind: "memo", parent: inW }),
  event("referent:tn", "created", { id: "tn", kind: "topic", label: "N", parent: inW }),
  event("referent:cn", "created", { id: "cn", kind: "comment", label: "N", parent: { kind: "document", id: "d" } }, bob),
  event("referent:gn", "created", { id: "gn", kind: "comment", label: "N", parent: { kind: "document", id: "e" } }, guest),
  event("workspace:z", "created", { id: "z", name: "Z" }),
  event("referent:zr", "created", { id: "zr", kind: "topic", label: "Z", parent: { kind: "workspace", id: "z" } }),
  // The memo `pm` of `w` has an access of its own, `pa`, owned by alice, where frank is an editor and carol a viewer.
  event("referent:pm", "created", { id: "pm", kind: "memo", parent: inW }),
  event("document:pd", "created", { id: "pd" }),
  event("textChunk:ps", "created", { id: "ps", document: "pd" }),
  event("referent:pc", "created", { id: "pc", kind: "comment", label: "P", parent: { kind: "document", id: "pd" } }),
  event("access:pa", "created", { workspace: "w", owner: "alice" }),
  event("access:pa", "granted", { user: "frank", role: "editor" }),
  event("access:pa", "granted", { user: "carol", role: "viewer" }),
  event("assignment:pm", "reassigned", { access: "pa", from: "wa" }),
  event("access:oa", "created", { workspace: "w", owner: "frank" }),
]);

const authorize = createPolicy({ load });

const text = (piece = "p") => ({ kind: "text", chunk: "s", start: { piece, offset: 0 }, end: { piece, offset: 0 } });
const inX = { kind: "text", chunk: "x", start: { piece: "q", offset: 0 }, end: { piece: "q", offset: 3 } };
const write = { piece: { id: "n", text: "!" }, after: null };
const block = (content: Record<string, string>) => ({ block: { id: "b", ...content }, after: null });

type Case = [who: string, target: string, command: string, payload: unknown, expected: string];

const cases: Case[] = [
  ["eve", "workspace:u", "create", { id: "u", name: "U" }, "ok"],
  ["alice", "access:n", "create", { workspace: "w", owner: "alice" }, "ok"],
  ["eve", "access:n", "create", { workspace: "w", owner: "eve" }, "needsRole"],
  ["alice", "access:n", "create", { workspace: "w", owner: "bob" }, "malformed"],
  ["alice", "access:n", "create", { workspace: "m", owner: "alice" }, "unknownScope"],
  ["alice", "access:va", "create", { workspace: "w", owner: "alice" }, "malformed"],
  ["alice", "assignment:t", "assign", { access: "pa" }, "ok"],
  ["alice", "assignment:t", "assign", {}, "malformed"],
  ["alice", "assignment:t", "assign", { access: "oa" }, "needsRole"],
  ["alice", "assignment:t", "assign", { access: "va" }, "notInScope"],
  ["frank", "assignment:pm", "assign", { access: "oa" }, "needsRole"],
  ["dave", "assignment:t", "assign", { access: "pa" }, "needsRole"],
  ["frank", "textChunk:ps", "writeText", write, "ok"],
  ["dave", "textChunk:ps", "writeText", write, "needsRole"],
  ["frank", "textChunk:s", "writeText", write, "needsRole"],
  ["carol", "referent:pc", "promote", { parent: inW }, "needsRole"],
  ["frank", "referent:pc", "promote", { parent: inW }, "needsRole"],
  ["alice", "referent:pc", "promote", { parent: inW }, "ok"],
  ["alice", "access:wa", "grant", { user: "eve", role: "viewer" }, "ok"],
  ["bob", "access:wa", "grant", { user: "eve", role: "viewer" }, "needsRole"],
  ["dave", "textChunk:s", "writeText", write, "ok"],
  ["carol", "textChunk:s", "writeText", write, "needsRole"],
  ["bob", "textChunk:s", "writeText", write, "needsRole"],
  ["bob", "textChunk:cs", "writeText", write, "domain"],
  ["carol", "textChunk:cs", "writeText", write, "ok"],
  ["eve", "textChunk:cs", "writeText", write, "needsRole"],
  ["dave", "textChunk:new", "create", { id: "new", document: "d" }, "ok"],
  ["dave", "textChunk:new", "create", { id: "new", document: "missing" }, "unknownScope"],
  ["dave", "textChunk:s", "beginMoveOut", { target: "x" }, "needsRole"],
  ["alice", "textChunk:s", "beginMoveOut", { target: "x" }, "ok"],
  ["dave", "textChunk:s", "restoreRange", { spans: [] }, "ok"],
  ["carol", "textChunk:s", "restoreRange", { spans: [] }, "needsRole"],
  ["alice", "textChunk:s", "placeRange", {}, "systemOnly"],
  ["alice", "textChunk:s", "completeMoveOut", {}, "systemOnly"],
  ["alice", "referent:sec", "deleteAsPartOf", { document: "d" }, "systemOnly"],
  ["alice", "referent:sec", "restoreAsPartOf", { document: "d" }, "systemOnly"],
  ["alice", "referent:t", "deriveName", { name: "T" }, "systemOnly"],
  ["carol", "textChunk:ts", "writeText", write, "ok"],
  ["bob", "textChunk:ts", "writeText", write, "needsRole"],
  ["dave", "document:mnd", "create", { id: "mnd" }, "ok"],
  ["carol", "document:mnd", "create", { id: "mnd" }, "needsRole"],
  ["carol", "document:tnd", "create", { id: "tnd" }, "ok"],
  ["dave", "document:zzd", "create", { id: "zzd" }, "unknownScope"],
  ["dave", "document:n", "create", { id: "n" }, "malformed"],
  ["dave", "document:d", "addBlock", block({ kind: "text", chunk: "s" }), "ok"],
  ["carol", "document:d", "addBlock", block({ kind: "text", chunk: "s" }), "needsRole"],
  ["dave", "document:d", "addBlock", block({ kind: "embed", referent: "t" }), "ok"],
  ["dave", "document:d", "addBlock", block({ kind: "embed", referent: "zr" }), "needsRole"],
  ["dave", "document:d", "addBlock", { block: { id: "b", kind: "embed" }, after: null }, "malformed"],
  ["dave", "document:d", "restoreBlock", block({ kind: "text", chunk: "s" }), "ok"],
  ["carol", "document:d", "restoreBlock", block({ kind: "text", chunk: "s" }), "needsRole"],
  ["dave", "document:d", "restoreBlock", block({ kind: "embed", referent: "zr" }), "needsRole"],
  ["dave", "document:d", "removeBlock", { block: "b" }, "ok"],
  ["dave", "document:d", "moveBlockIn", block({ kind: "text", chunk: "ss" }), "ok"],
  ["dave", "document:d", "moveBlockIn", block({ kind: "embed", referent: "sec" }), "ok"],
  ["dave", "document:d", "moveBlockIn", block({ kind: "text", chunk: "x" }), "needsRole"],
  ["carol", "document:td", "moveBlockIn", block({ kind: "text", chunk: "s" }), "needsRole"],
  ["carol", "document:td", "moveBlockIn", block({ kind: "embed", referent: "sec" }), "needsRole"],
  ["dave", "document:d", "moveBlockIn", { block: { id: "b", kind: "text" }, previous: [] }, "malformed"],
  ["dave", "document:d", "moveBlockOut", { block: "b", to: "sd" }, "ok"],
  ["carol", "document:d", "moveBlockOut", { block: "b", to: "sd" }, "needsRole"],
  ["alice", "textChunk:s", "moveAsPartOf", { document: "sd", from: "d" }, "systemOnly"],
  ["alice", "referent:sec", "moveAsPartOf", { document: "td", from: "d" }, "systemOnly"],
  ["carol", "document:td", "styleBlock", { block: "b", style: "h" }, "ok"],
  ["dave", "referent:n", "create", { id: "n", kind: "section", parent: { kind: "document", id: "d" } }, "ok"],
  ["carol", "referent:n", "create", { id: "n", kind: "section", parent: { kind: "document", id: "d" } }, "needsRole"],
  ["carol", "referent:n", "create", { id: "n", kind: "section", parent: { kind: "document", id: "td" } }, "ok"],
  ["dave", "textChunk:ss", "writeText", write, "ok"],
  ["carol", "textChunk:ss", "writeText", write, "needsRole"],
  ["carol", "textChunk:tss", "writeText", write, "ok"],
  ["bob", "textChunk:tss", "writeText", write, "needsRole"],
  ["dave", "referent:sec", "rename", { label: "S" }, "ok"],
  ["carol", "referent:sec", "rename", { label: "S" }, "needsRole"],
  ["carol", "referent:tsec", "delete", {}, "ok"],
  ["dave", "referent:sec", "restore", {}, "ok"],
  ["carol", "referent:sec", "restore", {}, "needsRole"],
  ["dave", "referent:n", "create", { id: "n", kind: "memo", parent: inW }, "ok"],
  ["carol", "referent:n", "create", { id: "n", kind: "memo", parent: inW }, "needsRole"],
  ["carol", "referent:m", "rename", { label: "D2" }, "ok"],
  ["bob", "document:cnd", "create", { id: "cnd" }, "domain"],
  ["bob", "referent:n", "create", { id: "n", kind: "comment", label: "ES", parent: { kind: "document", id: "d" } }, "ok"],
  ["bob", "referent:n", "create", { id: "n", kind: "topic", label: "ES", parent: { kind: "workspace", id: "w" } }, "needsRole"],
  ["carol", "referent:n", "create", { id: "n", kind: "topic", label: "ES", parent: { kind: "workspace", id: "w" } }, "ok"],
  ["bob", "referent:c", "rename", { label: "ES?" }, "domain"],
  ["bob", "referent:t", "rename", { label: "ES?" }, "needsRole"],
  ["carol", "referent:c", "rename", { label: "ES?" }, "ok"],
  ["carol", "referent:c", "promote", { parent: { kind: "workspace", id: "w" } }, "ok"],
  ["bob", "referent:c", "promote", { parent: { kind: "workspace", id: "w" } }, "needsRole"],
  ["alice", "referent:c", "promote", { parent: { kind: "workspace", id: "v" } }, "notInScope"],
  ["carol", "referent:t", "markAsRelation", {}, "ok"],
  ["bob", "referent:t", "markAsRelation", {}, "needsRole"],
  ["carol", "referent:t", "unmarkAsRelation", {}, "ok"],
  ["bob", "link:n", "create", { id: "n", kind: "refersTo", source: text(), target: { kind: "referent", id: "c" } }, "domain"],
  ["bob", "link:n", "create", { id: "n", kind: "refersTo", source: text(), target: { kind: "referent", id: "t" } }, "domain"],
  ["carol", "link:n", "create", { id: "n", kind: "refersTo", source: text(), target: { kind: "referent", id: "t" } }, "ok"],
  ["carol", "link:n", "create", { id: "n", kind: "refersTo", target: { kind: "referent", id: "t" } }, "malformed"],
  ["bob", "link:l", "delete", {}, "domain"],
  ["bob", "link:l", "retarget", { target: { kind: "referent", id: "t" } }, "domain"],
  ["carol", "link:l", "delete", {}, "ok"],
  ["eve", "link:l", "delete", {}, "needsRole"],
  ["bob", "link:l", "restore", {}, "domain"],
  ["eve", "link:l", "restore", {}, "needsRole"],
  ["alice", "assignment:m", "create", {}, "systemOnly"],
  ["alice", "assignment:m", "follow", { follows: "w" }, "systemOnly"],
  ["eve", "unknown:z", "do", {}, "unknownScope"],
  ["guest-1", "workspace:u", "create", { id: "u", name: "U" }, "needsSignIn"],
  ["guest-1", "access:n", "create", { workspace: "v", owner: "guest-1" }, "needsSignIn"],
  ["guest-1", "textChunk:x", "writeText", write, "needsRole"],
  ["guest-1", "referent:n", "create", { id: "n", kind: "comment", label: "ES", parent: { kind: "document", id: "e" } }, "ok"],
  ["guest-1", "referent:n", "create", { id: "n", kind: "comment", label: "ES", parent: { kind: "document", id: "d" } }, "needsRole"],
  ["guest-1", "document:gnd", "create", { id: "gnd" }, "domain"],
  ["guest-2", "document:gnd", "create", { id: "gnd" }, "domain"],
  ["guest-1", "textChunk:gs", "writeText", write, "domain"],
  ["guest-2", "textChunk:gs", "writeText", write, "domain"],
  ["user:guest-1", "textChunk:gs", "writeText", write, "domain"],
  ["guest-1", "link:n", "create", { id: "n", kind: "refersTo", source: inX, target: { kind: "referent", id: "g" } }, "domain"],
  ["guest-2", "link:n", "create", { id: "n", kind: "refersTo", source: inX, target: { kind: "referent", id: "g" } }, "domain"],
  ["eve", "referent:n", "create", { id: "n", kind: "comment", label: "ES", parent: { kind: "document", id: "e" } }, "ok"],
  ["eve", "textChunk:x", "writeText", write, "needsRole"],
  ["alice", "access:va", "grantGroup", { group: "everyone", role: "commenter" }, "ok"],
  ["bob", "access:va", "grantGroup", { group: "everyone", role: "commenter" }, "needsRole"],
  ["alice", "access:va", "revokeGroup", { group: "signedIn" }, "ok"],
];

const actorOf = (who: string) => {
  if (who.startsWith("user:")) return Actor.user(who.slice("user:".length));
  return who.startsWith("guest-") ? Actor.anonymous(who) : Actor.user(who);
};

describe("Policy", () => {
  it.each(cases)("%s sends %s %s: %s", async (who, stream, kind, payload, expected) => {
    const [targetKind, name] = stream.split(":") as [string, string];
    const target = { kind: targetKind, id: id(name) };
    const result = await authorize({ actor: actorOf(who), target, command: Command.create(kind, resolve(payload)) });
    const outcome = result.ok ? (result.authority === "domainDefault" ? "domain" : "ok") : result.reason.kind;
    expect(outcome).toBe(expected);
  });

  it("allows any command of the system actor", async () => {
    const command = Command.create("writeText", write);
    expect(await authorize({ actor: Actor.system, target: { kind: "textChunk", id: "x" }, command })).toEqual({ ok: true, authority: "granted" });
  });

  it("lets an actor read what they or their groups hold viewer or above on, and the system everything", async () => {
    expect(await canRead(load, Actor.user("bob"), { kind: "textChunk", id: "s" })).toBe(true);
    expect(await canRead(load, Actor.user("bob"), { kind: "access", id: id("wa") })).toBe(true);
    expect(await canRead(load, Actor.user("bob"), { kind: "assignment", id: "s" })).toBe(true);
    // The memo `pm` is decided by its own access, whatever its readers hold in the workspace.
    expect(await canRead(load, Actor.user("bob"), { kind: "textChunk", id: "ps" })).toBe(false);
    expect(await canRead(load, Actor.user("frank"), { kind: "textChunk", id: "ps" })).toBe(true);
    expect(await canRead(load, Actor.user("frank"), { kind: "access", id: id("wa") })).toBe(false);
    // Workspace `v` lets everyone comment, and so read.
    expect(await canRead(load, Actor.user("bob"), { kind: "textChunk", id: "x" })).toBe(true);
    expect(await canRead(load, Actor.user("eve"), { kind: "textChunk", id: "s" })).toBe(false);
    expect(await canRead(load, Actor.user("alice"), { kind: "textChunk", id: "unknown" })).toBe(false);
    expect(await canRead(load, Actor.user("bob"), { kind: "workspacesOf", id: "bob" })).toBe(true);
    expect(await canRead(load, Actor.user("alice"), { kind: "workspacesOf", id: "bob" })).toBe(false);
    expect(await canRead(load, Actor.anonymous("bob"), { kind: "workspacesOf", id: "bob" })).toBe(false);
    expect(await canRead(load, Actor.system, { kind: "textChunk", id: "x" })).toBe(true);
    expect(await canRead(load, Actor.anonymous("guest-1"), { kind: "textChunk", id: "x" })).toBe(true);
    expect(await canRead(load, Actor.anonymous("guest-1"), { kind: "textChunk", id: "s" })).toBe(false);
  });
});
