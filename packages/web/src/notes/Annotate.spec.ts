import { describe, expect, it } from "vitest";

import { AliasId, DocumentId, LinkId, PieceId, ReferentId, TextChunkId, WorkspaceId } from "@/core/domain/id";
import type { LinkState } from "@/core/domain/link/Link";

import { Annotate, type SelectedSpan, type Step } from "./Annotate";

const piece = PieceId.generate();
const chunk = TextChunkId.generate();
const span: SelectedSpan = { chunk, start: { piece, offset: 0 }, end: { piece, offset: 1 }, text: "ES" };

const summaryOf = (steps: readonly Step[]) => steps.map((step) => `${step.target.kind}.${step.kind}`);
const linkOf = (step: Step | undefined) => step?.payload as Omit<LinkState, "deleted">;

describe("Annotate", () => {
  it("links a span to an existing referent, naming an existing alias", () => {
    const referent = ReferentId.generate();
    const alias = AliasId.generate();
    const steps = Annotate.toExisting(span, referent, alias);
    expect(summaryOf(steps)).toEqual(["link.create"]);
    expect(linkOf(steps[0])).toMatchObject({
      kind: "refersTo",
      source: { kind: "text", chunk, start: span.start, end: span.end },
      target: { kind: "referent", id: referent, alias },
    });
  });

  it("adds the span as an alias before linking to it", () => {
    const referent = ReferentId.generate();
    const steps = Annotate.toExisting(span, referent, { add: "ES" });
    expect(summaryOf(steps)).toEqual(["referent.addAlias", "link.create"]);
    const added = steps[0]?.payload as { alias: AliasId; text: string };
    expect(added.text).toBe("ES");
    expect(linkOf(steps[1]).target).toEqual({ kind: "referent", id: referent, alias: added.alias });
  });

  it("creates a new topic with its details before linking the span to it", () => {
    const workspace = WorkspaceId.generate();
    const steps = Annotate.toNewTopic(span, workspace);
    expect(summaryOf(steps)).toEqual([
      "referent.create", "document.create", "textChunk.create", "document.addChunk", "link.create", "link.create",
    ]);
    expect(steps[0]?.payload).toMatchObject({ kind: "topic", label: "ES", parent: { kind: "workspace", id: workspace } });
    const referent = steps[0]!.target.id;
    const document = steps[1]!.target.id;
    expect(steps[1]?.payload).toMatchObject({ title: "ES", parent: { kind: "referent", id: referent } });
    expect(steps[2]?.payload).toEqual({ id: steps[2]!.target.id, document });
    expect(linkOf(steps[4])).toMatchObject({
      kind: "describedBy",
      source: { kind: "referent", id: referent },
      target: { kind: "document", id: document },
    });
    expect(linkOf(steps[5]).target).toEqual({ kind: "referent", id: referent });
  });

  it("creates a memo of the workspace with its details, writing its text only when there is some", () => {
    const workspace = WorkspaceId.generate();
    const { memo, document, chunk: text, steps } = Annotate.newMemo("買い物", workspace, "牛乳と卵");
    expect(summaryOf(steps)).toEqual([
      "referent.create", "document.create", "textChunk.create", "document.addChunk", "link.create", "textChunk.writeText",
    ]);
    expect(steps[0]?.payload).toEqual({ id: memo, kind: "memo", label: "買い物", parent: { kind: "workspace", id: workspace } });
    expect(steps[1]?.payload).toMatchObject({ id: document, parent: { kind: "referent", id: memo } });
    expect(steps[5]).toMatchObject({ target: { kind: "textChunk", id: text }, payload: { piece: { text: "牛乳と卵" }, after: null } });
    expect(summaryOf(Annotate.newMemo("空", workspace).steps)).not.toContain("textChunk.writeText");
  });

  it("states a relation by a link from the subject besides the mention, which states none", () => {
    const [subject, relation, referent] = [ReferentId.generate(), ReferentId.generate(), ReferentId.generate()];
    const relating = { subject, relation };
    const relates = { kind: "relation", source: { kind: "referent", id: subject }, relation };
    const existing = Annotate.toExisting(span, referent, undefined, relating);
    expect(existing.map(linkOf).map((link) => link.kind)).toEqual(["refersTo", "relation"]);
    expect(linkOf(existing[0])).not.toHaveProperty("relation");
    expect(linkOf(existing[1])).toMatchObject({ ...relates, target: { kind: "referent", id: referent } });
    expect(linkOf(Annotate.toExisting(span, referent, { add: "ES" }, relating)[2])).toMatchObject(relates);
    const created = Annotate.toNewTopic(span, WorkspaceId.generate(), relating);
    expect(linkOf(created.at(-1))).toMatchObject({ ...relates, target: linkOf(created.at(-2)).target });
    expect(Annotate.toExisting(span, referent)).toHaveLength(1);
  });

  it("creates a relation with its details, and defines its inverse and a broader relation", () => {
    const workspace = WorkspaceId.generate();
    const { relation, steps } = Annotate.newRelation("父親", workspace);
    expect(steps[0]?.payload).toMatchObject({ id: relation, kind: "topic", label: "父親" });
    expect(steps.at(-1)).toEqual({ target: { kind: "referent", id: relation }, kind: "markAsRelation", payload: {} });
    const parent = ReferentId.generate();
    const child = ReferentId.generate();
    expect(linkOf(Annotate.defineBroader(relation, parent))).toMatchObject({
      kind: "subRelationOf", source: { kind: "referent", id: relation }, target: { kind: "referent", id: parent },
    });
    expect(linkOf(Annotate.defineInverse(parent, child))).toMatchObject({
      kind: "inverseOf", source: { kind: "referent", id: parent }, target: { kind: "referent", id: child },
    });
  });

  it("states a relation between two referents", () => {
    const [a, relation, b] = [ReferentId.generate(), ReferentId.generate(), ReferentId.generate()];
    expect(linkOf(Annotate.relate(a, relation, b))).toMatchObject({
      kind: "relation", source: { kind: "referent", id: a }, target: { kind: "referent", id: b }, relation,
    });
  });

  it("changes or removes the relation of a link", () => {
    const link = LinkId.generate();
    const relation = ReferentId.generate();
    expect(Annotate.relabel(link, relation)).toEqual({ target: { kind: "link", id: link }, kind: "relabel", payload: { relation } });
    expect(Annotate.unrelate(link)).toEqual({ target: { kind: "link", id: link }, kind: "delete", payload: {} });
  });

  it("adds a comment labeled with the span, its text written into its details", () => {
    const document = DocumentId.generate();
    const steps = Annotate.comment(span, document, "あとで調べる");
    expect(summaryOf(steps)).toEqual([
      "referent.create", "document.create", "textChunk.create", "document.addChunk", "link.create",
      "textChunk.writeText", "link.create",
    ]);
    expect(steps[0]?.payload).toMatchObject({ kind: "comment", label: "ES", parent: { kind: "document", id: document } });
    expect(steps[5]?.target).toEqual(steps[2]?.target);
    expect(steps[5]?.payload).toMatchObject({ piece: { text: "あとで調べる" }, after: null });
  });
});
