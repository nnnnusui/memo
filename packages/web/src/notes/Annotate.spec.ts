import { describe, expect, it } from "vitest";

import { AliasId, EntityId, PieceId } from "@/domain/id";
import type { LinkState } from "@/domain/link/Link";

import { Annotate, type SelectedSpan, type Step } from "./Annotate";

const piece = PieceId.generate();
const span: SelectedSpan = { start: { piece, offset: 0 }, end: { piece, offset: 1 }, text: "ES" };

const summaryOf = (steps: readonly Step[]) => steps.map((step) => `${step.target.kind}.${step.kind}`);
const linkOf = (step: Step | undefined) => step?.payload as Omit<LinkState, "deleted">;

describe("Annotate", () => {
  it("links a span to an existing entity, naming an existing alias", () => {
    const entity = EntityId.generate();
    const alias = AliasId.generate();
    const steps = Annotate.toExisting(span, entity, alias);
    expect(summaryOf(steps)).toEqual(["link.create"]);
    expect(linkOf(steps[0])).toMatchObject({
      kind: "refersTo",
      source: { kind: "text", start: span.start, end: span.end },
      target: { kind: "entity", id: entity, alias },
    });
  });

  it("adds the span as an alias before linking to it", () => {
    const entity = EntityId.generate();
    const steps = Annotate.toExisting(span, entity, { add: "ES" });
    expect(summaryOf(steps)).toEqual(["entity.addAlias", "link.create"]);
    const added = steps[0]?.payload as { alias: AliasId; text: string };
    expect(added.text).toBe("ES");
    expect(linkOf(steps[1]).target).toEqual({ kind: "entity", id: entity, alias: added.alias });
  });

  it("creates a new concept with its details before linking the span to it", () => {
    const steps = Annotate.toNewConcept(span);
    expect(summaryOf(steps)).toEqual([
      "entity.create", "document.create", "section.create", "document.addSection", "link.create", "link.create",
    ]);
    expect(steps[0]?.payload).toMatchObject({ kind: "term", label: "ES" });
    const entity = steps[0]!.target.id;
    const document = steps[1]!.target.id;
    expect(steps[2]?.payload).toEqual({ id: steps[2]!.target.id, document });
    expect(linkOf(steps[4])).toMatchObject({
      kind: "describedBy",
      source: { kind: "entity", id: entity },
      target: { kind: "document", id: document },
    });
    expect(linkOf(steps[5]).target).toEqual({ kind: "entity", id: entity });
  });

  it("adds a memo labeled with the span, its text written into its details", () => {
    const steps = Annotate.memo(span, "あとで調べる");
    expect(summaryOf(steps)).toEqual([
      "entity.create", "document.create", "section.create", "document.addSection", "link.create",
      "section.writeText", "link.create",
    ]);
    expect(steps[0]?.payload).toMatchObject({ kind: "memo", label: "ES" });
    expect(steps[5]?.target).toEqual(steps[2]?.target);
    expect(steps[5]?.payload).toMatchObject({ piece: { text: "あとで調べる" }, after: null });
  });
});
