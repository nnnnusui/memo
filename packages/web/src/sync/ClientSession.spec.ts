import { describe, expect, it } from "vitest";

import { PieceId, type SectionId } from "@/domain/id";
import type { SectionState } from "@/domain/section/Section";
import { Actor } from "@/shared/core/es/Actor";
import { VisibleText } from "@/web/text/VisibleText";

import { startLocalServer } from "./LocalServer";
import { seedNote } from "./seed";
import { connectClient, type ClientSession } from "./ClientSession";

/** Resolves once timers of `ms` and the promises they start have run. */
const settle = (ms = 20) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const charsOf = (session: ClientSession, section: SectionId) => {
  const state = session.view({ kind: "section", id: section }) as SectionState | undefined;
  return state ? VisibleText.of(state.placement, session.pieceText) : [];
};
const textOf = (session: ClientSession, section: SectionId) => charsOf(session, section).map((c) => c.text).join("");

/** Sends the edit from the current text of `session` to `next`, as the editor commits a draft. */
const edit = (session: ClientSession, section: SectionId, next: string) => {
  for (const command of VisibleText.diff(charsOf(session, section), next, PieceId.generate)) {
    session.submit({ kind: "section", id: section }, command.kind, command.payload);
  }
};

const setup = async () => {
  const server = startLocalServer();
  const { section, stored } = seedNote(server, Actor.user("A"));
  await stored;
  const a = connectClient(server, "A", { latency: 0 });
  const b = connectClient(server, "B", { latency: 0 });
  await settle();
  return { server, section, a, b };
};

describe("client sessions on a local server", () => {
  it("read the stored note when they connect", async () => {
    const { section, a, b } = await setup();
    expect(textOf(a, section)).toMatch(/^Event Sourcing では/);
    expect(textOf(b, section)).toBe(textOf(a, section));
    // The topic mentioned in the text, and the link to its details.
    expect(a.ids("link")).toHaveLength(2);
  });

  it("show an edit at once and on the other client after the server stores it", async () => {
    const { section, a, b } = await setup();
    const before = textOf(a, section);
    edit(a, section, `${before}!`);
    expect(textOf(a, section)).toBe(`${before}!`);
    expect(a.pendingCount()).toBe(1);

    await settle();
    expect(textOf(b, section)).toBe(`${before}!`);
    expect(a.pendingCount()).toBe(0);
  });

  it("converge when an offline client comes back online", async () => {
    const { section, a, b } = await setup();
    const before = textOf(a, section);
    b.setOnline(false);
    edit(a, section, `A${before}`);
    edit(b, section, `${before}B`);
    await settle();
    expect(textOf(b, section)).toBe(`${before}B`);

    b.setOnline(true);
    await settle();
    expect(textOf(a, section)).toBe(`A${before}B`);
    expect(textOf(b, section)).toBe(textOf(a, section));
    expect(b.pendingCount()).toBe(0);
  });

  it("drop and record a command the server rejects", async () => {
    const { section, a } = await setup();
    a.submit({ kind: "section", id: section }, "removeRange", {
      from: { piece: PieceId.generate(), offset: 0 },
      to: { piece: PieceId.generate(), offset: 0 },
    });
    await settle();
    expect(a.pendingCount()).toBe(0);
    expect(a.rejections()).toHaveLength(1);
  });
});
