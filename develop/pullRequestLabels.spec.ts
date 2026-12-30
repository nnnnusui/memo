import { describe, expect, it } from "vitest";

import { labels, labelsOf } from "./pullRequestLabels.ts";

const commit = (message: string, ...files: string[]) => ({ message, files });
const feature = commit("Add a thing", "a.ts", "b.ts");

describe("the labels of a pull request", () => {
  it("tells other work beside a feature only when it is on files that the feature did not change", () => {
    expect(labelsOf([feature, commit(":lipstick: Style", "a.ts")])).toEqual([labels.feature]);
    expect(labelsOf([commit(":lipstick: Style", "a.ts", "c.ts"), feature])).toEqual([labels.feature, labels.design]);
    expect(labelsOf([feature, commit(":bug: Fix", "b.ts"), commit(":recycle: Move", "c.ts")])).toEqual([labels.feature, labels.refactor]);
  });

  it("tells every kind of work where there is no feature", () => {
    expect(labelsOf([commit(":broom: Clean", "a.ts"), commit(":bug: Fix", "a.ts")])).toEqual([labels.refactor, labels.bug]);
    expect(labelsOf([commit(":recycle: Reword", "a.md")])).toEqual([labels.refactor]);
  });

  it("tells documents only where there is nothing else, and not by those that other work changed", () => {
    expect(labelsOf([commit(":memo: Plan", "docs/plan.md")])).toEqual([labels.docs]);
    expect(labelsOf([commit(":memo: Plan", "docs/plan.md"), feature])).toEqual([labels.feature]);
    expect(labelsOf([commit(":memo: Plan", "docs/plan.md"), commit(":test_tube: Test", "a.spec.ts")])).toEqual([labels.test]);
    expect(labelsOf([feature, commit(":lipstick: Style", "a.ts", "docs/a.md")])).toEqual([labels.feature]);
  });

  it("passes over a prefix of no kind, such as that of a merge", () => {
    expect(labelsOf([commit(":eyes: Merge", "a.ts")])).toEqual([]);
  });
});
