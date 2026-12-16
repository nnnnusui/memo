import { describe, expect, it } from "vitest";

import { AliasId, DocumentId, PieceId, ReferentId, SectionId, WorkspaceId } from "@/core/domain/id";
import type { LinkState } from "@/core/domain/link/Link";

import { Annotate, type SelectedSpan, type Step } from "./Annotate";

const piece = PieceId.generate();
const section = SectionId.generate();
const span: SelectedSpan = { section, start: { piece, offset: 0 }, end: { piece, offset: 1 }, text: "ES" };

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
      source: { kind: "text", section, start: span.start, end: span.end },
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
      "referent.create", "document.create", "section.create", "document.addSection", "link.create", "link.create",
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

  it("adds a comment labeled with the span, its text written into its details", () => {
    const document = DocumentId.generate();
    const steps = Annotate.comment(span, document, "あとで調べる");
    expect(summaryOf(steps)).toEqual([
      "referent.create", "document.create", "section.create", "document.addSection", "link.create",
      "section.writeText", "link.create",
    ]);
    expect(steps[0]?.payload).toMatchObject({ kind: "comment", label: "ES", parent: { kind: "document", id: document } });
    expect(steps[5]?.target).toEqual(steps[2]?.target);
    expect(steps[5]?.payload).toMatchObject({ piece: { text: "あとで調べる" }, after: null });
  });
});
