import { describe, expect, it } from "vitest";

import { DocumentId, PieceId, TextChunkId } from "@/core/domain/id";
import { Command, type AnyCommand } from "@/shared/core/es/runtime/Command";
import { StandardSchema } from "@/shared/type/struct/StandardSchema";

import { aggregates } from "./aggregates";

/** The issues the validator of the aggregate `kind` gives for `command`. */
const issuesOf = (kind: string, command: unknown) => {
  const validate = aggregates[kind]?.validate;
  if (!validate) throw new Error(`No validator for ${kind}`);
  return StandardSchema.issuesOf(validate, command);
};

const write = (payload: unknown): AnyCommand => Command.create("writeText", payload);

describe("aggregates' command validators", () => {
  it("gives every aggregate a validator", () => {
    expect(Object.entries(aggregates).filter(([, aggregate]) => !aggregate.validate).map(([kind]) => kind)).toEqual([]);
  });

  it("accepts a command of the aggregate's types", async () => {
    const piece = { id: PieceId.generate(), text: "Hi" };
    expect(await issuesOf("textChunk", write({ piece, after: null }))).toEqual([]);
    expect(await issuesOf("textChunk", write({ piece, after: { piece: piece.id, offset: 1 } }))).toEqual([]);
  });

  it("accepts a link labeled with a relation, and relabeling it", async () => {
    const end = { kind: "referent", id: "a" };
    const create = Command.create("create", { id: "l", kind: "relation", source: end, target: end, relation: "r" });
    expect(await issuesOf("link", create)).toEqual([]);
    expect(await issuesOf("link", Command.create("relabel", { relation: "r" }))).toEqual([]);
    expect(await issuesOf("link", Command.create("relabel", {}))).toEqual([expect.stringMatching(/^payload\.relation: /)]);
    expect(await issuesOf("link", Command.create("relabel", { relation: 1 }))).toEqual([
      expect.stringMatching(/^payload\.relation: /),
    ]);
  });

  it("accepts promoting a comment into a workspace, and marking a topic as a relation", async () => {
    expect(await issuesOf("referent", Command.create("promote", { parent: { kind: "workspace", id: "w" } }))).toEqual([]);
    expect(await issuesOf("referent", Command.create("promote", { parent: { kind: "document", id: "d" } }))).toEqual([
      expect.stringMatching(/^payload\.parent\.kind: /),
    ]);
    expect(await issuesOf("referent", Command.create("markAsRelation", {}))).toEqual([]);
  });

  it("accepts a referent created under the parent its kind may have, and refuses another", async () => {
    const create = (kind: string, parent: unknown) => issuesOf("referent", Command.create("create", { id: "r", kind, parent }));
    expect(await create("section", { kind: "document", id: "d" })).toEqual([]);
    expect(await create("topic", { kind: "workspace", id: "w" })).toEqual([]);
    expect(await create("section", { kind: "workspace", id: "w" })).not.toEqual([]);
    expect(await create("comment", { kind: "workspace", id: "w" })).not.toEqual([]);
    expect(await create("memo", { kind: "document", id: "d" })).not.toEqual([]);
  });

  it("refuses an unknown kind with an issue at the kind alone", async () => {
    const [issue, ...rest] = await issuesOf("textChunk", Command.create("dropTable", {}));
    expect(rest).toEqual([]);
    expect(issue).toMatch(/^kind: /);
    expect(issue).toContain("\"writeText\"");
  });

  it("refuses a kind of another aggregate", async () => {
    const issues = await issuesOf("link", Command.create("writeText", { piece: { id: "p", text: "x" }, after: null }));
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatch(/^kind: /);
  });

  it("refuses a payload of the wrong shape, where it is wrong", async () => {
    expect(await issuesOf("textChunk", write({ piece: { id: 1, text: "Hi" }, after: null }))).toEqual([
      "payload.piece.id: expected string, got 1",
    ]);
    expect(await issuesOf("textChunk", write({ piece: { id: "p", text: "Hi" } }))).toEqual([
      expect.stringMatching(/^payload\.after: /),
    ]);
  });

  it("refuses a property the command's type does not name, since the payload is stored as it is", async () => {
    const create = Command.create("create", { id: TextChunkId.generate(), document: DocumentId.generate(), extra: 1 });
    expect(await issuesOf("textChunk", create)).toEqual([expect.stringMatching(/^payload\.extra: /)]);
  });

  it("refuses wrong metadata", async () => {
    const command = { ...write({ piece: { id: "p", text: "Hi" }, after: null }), metadata: { id: 3, timestamp: 0 } };
    expect(await issuesOf("textChunk", command)).toEqual([expect.stringMatching(/^metadata\.id: /)]);
  });

  it("refuses a value that is not a command", async () => {
    expect(await issuesOf("textChunk", null)).not.toEqual([]);
    expect(await issuesOf("textChunk", "writeText")).not.toEqual([]);
  });
});
