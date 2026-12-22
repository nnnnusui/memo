import { describe, expect, it } from "vitest";

import type { ProcessInput } from "@/shared/core/es/runtime/Process";

import { SectionRemoval } from "./SectionRemoval";

const removed = (content: unknown): ProcessInput => ({
  kind: "event",
  event: { stream: "document:d", kind: "blockRemoved", payload: { block: "b", content }, metadata: { id: "ev" } } as never,
});

describe("SectionRemoval", () => {
  it("asks the referent of a removed embed to delete itself as a part of the document", () => {
    const input = removed({ kind: "embed", referent: "s" });
    expect(SectionRemoval.correlate(input)).toBe("ev");
    expect(SectionRemoval.step(undefined, input).commands).toEqual([{
      target: { kind: "referent", id: "s" }, idempotencyKey: "ev/delete", kind: "deleteAsPartOf", payload: { document: "d" },
    }]);
  });

  it("does nothing for a removed text block, or once the referent refuses", () => {
    expect(SectionRemoval.step(undefined, removed({ kind: "text", chunk: "c" })).commands).toEqual([]);
    const refused: ProcessInput = { kind: "rejected", idempotencyKey: "ev/delete", correlationId: "ev", error: { kind: "notPart" } };
    expect(SectionRemoval.correlate(refused)).toBe("ev");
    expect(SectionRemoval.step(undefined, refused).commands).toEqual([]);
  });
});
