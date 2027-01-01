import { describe, expect, it } from "vitest";

import type { ProcessInput } from "@/shared/core/es/runtime/Process";

import { EmbeddedSection } from "./EmbeddedSection";

const removed = (content: unknown): ProcessInput => ({
  kind: "event",
  event: { stream: "document:d", kind: "blockRemoved", payload: { block: "b", content }, metadata: { id: "ev" } } as never,
});

describe("EmbeddedSection", () => {
  it("asks the referent of a removed embed to delete itself as a part of the document", () => {
    const input = removed({ kind: "embed", referent: "s" });
    expect(EmbeddedSection.correlate(input)).toBe("ev");
    expect(EmbeddedSection.step(undefined, input).commands).toEqual([{
      target: { kind: "referent", id: "s" }, idempotencyKey: "ev/delete", kind: "deleteAsPartOf", payload: { document: "d" },
    }]);
  });

  it("asks it to come back as its embed is restored", () => {
    const input: ProcessInput = { kind: "event", event: {
      stream: "document:d", kind: "blockRestored", payload: { block: { id: "b", kind: "embed", referent: "s" }, after: null }, metadata: { id: "ev" },
    } as never };
    expect(EmbeddedSection.correlate(input)).toBe("ev");
    expect(EmbeddedSection.step(undefined, input).commands).toEqual([{
      target: { kind: "referent", id: "s" }, idempotencyKey: "ev/restore", kind: "restoreAsPartOf", payload: { document: "d" },
    }]);
  });

  it("does nothing for a removed text block, or once the referent refuses", () => {
    expect(EmbeddedSection.step(undefined, removed({ kind: "text", chunk: "c" })).commands).toEqual([]);
    const refused: ProcessInput = { kind: "rejected", idempotencyKey: "ev/delete", correlationId: "ev", error: { kind: "notPart" } };
    expect(EmbeddedSection.correlate(refused)).toBe("ev");
    expect(EmbeddedSection.step(undefined, refused).commands).toEqual([]);
  });
});
