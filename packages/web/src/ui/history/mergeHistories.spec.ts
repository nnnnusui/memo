import { describe, expect, it } from "vitest";

import { ReferentId } from "@/core/domain/id";

import { mergeHistories } from "./mergeHistories";

const [memo, section] = [ReferentId.generate(), ReferentId.generate()];
const part = (referent: ReferentId, times: readonly number[], hasMore = false) =>
  ({ referent, entries: times.map((ended) => ({ began: ended, ended, changes: [] })), hasMore });

const briefly = (...parts: ReturnType<typeof part>[]) => {
  const { rows, next } = mergeHistories(parts);
  const nameOf = (id: ReferentId) => (id === memo ? "memo" : "section");
  return [rows.map(({ referent, entry }) => `${nameOf(referent)} ${entry.ended}`).join(", "), next && nameOf(next)];
};

describe("histories in one list", () => {
  it("are in the order of time", () => {
    expect(briefly(part(memo, [9, 4]), part(section, [7, 2]))).toEqual(["memo 9, section 7, memo 4, section 2", undefined]);
  });

  it("wait for the one that was read the least far", () => {
    expect(briefly(part(memo, [9, 8], true), part(section, [7, 2], true))).toEqual(["memo 9, memo 8", "memo"]);
    expect(briefly(part(memo, [9, 8, 5, 1]), part(section, [7, 2], true)))
      .toEqual(["memo 9, memo 8, section 7, memo 5, section 2", "section"]);
  });
});
