import { describe, expect, it } from "vitest";

import { Actor } from "@/shared/core/es/Actor";

import { describeEntry } from "./describeEntry";

const at = (day: number, hour: number, minute: number) => new Date(2026, 11, day, hour, minute).getTime();
const change = (stream: string) => ({ stream, from: 1, to: 2 });
const alice = Actor.user("alice");

describe("the description of a history entry", () => {
  it("tells one's own changes from those of others, and what they were to", () => {
    const times = { began: at(28, 14, 2), ended: at(28, 14, 2) };
    expect(describeEntry({ actor: alice, ...times, changes: [change("textChunk:a"), change("document:d"), change("textChunk:b")] }, alice))
      .toEqual({ who: "自分", when: "2026/12/28 14:02", what: "テキスト 2 か所、ブロックの構成" });
    expect(describeEntry({ actor: Actor.user("bob"), ...times, changes: [change("document:d")] }, alice))
      .toMatchObject({ who: "bob", what: "ブロックの構成" });
    expect(describeEntry({ actor: alice, ...times, changes: [change("link:l"), change("textChunk:a")] }, alice))
      .toMatchObject({ what: "テキスト 1 か所、注釈 1 か所" });
    expect(describeEntry({ ...times, changes: [change("textChunk:a")] }, alice)).toMatchObject({ who: "システム" });
  });

  it("repeats the date only when the entry ends on another", () => {
    const span = (began: number, ended: number) => describeEntry({ actor: alice, began, ended, changes: [] }, alice).when;
    expect(span(at(28, 14, 2), at(28, 14, 10))).toBe("2026/12/28 14:02–14:10");
    expect(span(at(27, 23, 55), at(28, 0, 3))).toBe("2026/12/27 23:55–2026/12/28 00:03");
  });
});
