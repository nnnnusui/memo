import { describe, expect, it } from "vitest";

import { Actor } from "@/shared/core/es/Actor";
import { PieceId, type SectionId } from "@/core/domain/id";
import type { SectionState } from "@/core/domain/section/Section";
import { VisibleText } from "@/web/text/VisibleText";

import { memoryGuestToken } from "./GuestToken";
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
  const { workspace, section, stored } = seedNote(server, "A", { B: "editor" });
  await stored;
  const a = connectClient(server, "A", { latency: 0, grace: 0 });
  const b = connectClient(server, "B", { latency: 0, grace: 0 });
  const target = { kind: "section", id: section };
  a.retain(target);
  b.retain(target);
  await settle();
  return { server, workspace, section, a, b };
};

describe("client sessions on a local server", () => {
  it("come back as the same guest with the token they kept, and as a new one without it", () => {
    const server = startLocalServer();
    const kept = memoryGuestToken();
    const first = connectClient(server, undefined, { guestToken: kept });
    const again = connectClient(server, undefined, { guestToken: kept });
    const other = connectClient(server, undefined);
    expect(first.actor.kind).toBe("anonymous");
    expect(Actor.same(again.actor, first.actor)).toBe(true);
    expect(Actor.same(other.actor, first.actor)).toBe(false);
    for (const session of [first, again, other]) session.disconnect();
    server.stop();
  });

  it("read the stored note when they retain it, and the links on it when they watch them", async () => {
    const { section, a, b } = await setup();
    expect(textOf(a, section)).toMatch(/^Event Sourcing では/);
    expect(textOf(b, section)).toBe(textOf(a, section));
    const query = { kind: "linksOfSection", section } as const;
    expect(a.answer(query)).toBeUndefined();
    a.watch(query);
    await settle();
    // The link from the topic mentioned in the text.
    expect(a.answer(query)).toHaveLength(1);
  });

  it("read only what they retain, and resume a stream retained again after the version they kept", async () => {
    const { server, section, a } = await setup();
    const target = { kind: "section", id: section };
    expect(a.subscribed()).toEqual([`section:${section}`]);

    const c = connectClient(server, "A", { latency: 0, grace: 0 });
    const release = c.retain(target);
    await settle();
    const before = textOf(c, section);
    release();
    await settle();
    expect(c.subscribed()).toEqual([]);

    edit(a, section, `${before}!`);
    await settle();
    expect(textOf(c, section)).toBe(before);
    c.retain(target);
    await settle();
    expect(textOf(c, section)).toBe(`${before}!`);
  });

  it("keep a stream with pending commands subscribed until they are confirmed, and a released one for the grace period", async () => {
    const { server, section } = await setup();
    const c = connectClient(server, "A", { latency: 10, grace: 30 });
    const release = c.retain({ kind: "section", id: section });
    await settle(40);
    release();
    expect(c.subscribed()).toEqual([`section:${section}`]);
    await settle(60);
    expect(c.subscribed()).toEqual([]);

    c.submit({ kind: "section", id: section }, "writeText", { piece: { id: PieceId.generate(), text: "!" }, after: null });
    expect(c.subscribed()).toEqual([`section:${section}`]);
    await settle(100);
    expect(c.pendingCount()).toBe(0);
    await settle(60);
    expect(c.subscribed()).toEqual([]);
  });

  it("forget a stream and its text when their access is revoked, and read it again from the start once it is back", async () => {
    const { workspace, section, a, b } = await setup();
    const access = { kind: "access", id: workspace };
    const before = textOf(b, section);
    const pieces = (b.view({ kind: "section", id: section }) as SectionState).placement.map((range) => range.span.piece);

    a.submit(access, "revoke", { user: "B" });
    await settle(40);
    expect(b.view({ kind: "section", id: section })).toBeUndefined();
    expect(pieces.map((piece) => b.pieceText(piece))).toEqual(pieces.map(() => undefined));
    expect(b.subscribed()).toContain(`section:${section}`);

    a.submit(access, "grant", { user: "B", role: "viewer" });
    await settle(40);
    expect(textOf(b, section)).toBe(before);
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

  it("send a rejected command again once it is allowed, or discard it", async () => {
    const { server, workspace, section, a } = await setup();
    const c = connectClient(server, "C", { latency: 0, grace: 0 });
    const target = { kind: "section", id: section };
    const piece = { id: PieceId.generate(), text: "C!" };
    c.submit(target, "writeText", { piece, after: null });
    c.submit(target, "writeText", { piece: { id: PieceId.generate(), text: "?" }, after: null });
    await settle();
    expect(c.rejections().map((rejection) => rejection.target)).toEqual([target, target]);

    a.submit({ kind: "access", id: workspace }, "grant", { user: "C", role: "editor" });
    await settle();
    const [first, second] = c.rejections();
    c.resend(first!.id);
    c.discard(second!.id);
    expect(c.rejections()).toEqual([]);
    await settle();
    expect(c.rejections()).toEqual([]);
    expect(textOf(a, section)).toMatch(/^C!Event Sourcing/);
    expect(a.confirmed(target)).toEqual(a.view(target));
    c.disconnect();
  });

  it("tell where an operation stands, and each rejection once as it arrives", async () => {
    const { server, workspace, section, a } = await setup();
    const c = connectClient(server, "C", { latency: 0, grace: 0 });
    const told: string[] = [];
    const stop = c.onRejected((rejection) => told.push(rejection.id));
    const target = { kind: "section", id: section };
    const flow = c.submitFlow([{ target, kind: "writeText", payload: { piece: { id: PieceId.generate(), text: "C" }, after: null } }]);
    expect(c.statusOf(flow)).toEqual({ kind: "pending" });
    await settle();
    const status = c.statusOf(flow);
    expect(status.kind).toBe("rejected");
    const rejected = status.kind === "rejected" ? status.rejection.id : undefined;
    expect(told).toEqual([rejected]);
    expect(c.statusOf(rejected!)).toEqual(status);

    a.submit({ kind: "access", id: workspace }, "grant", { user: "C", role: "editor" });
    await settle();
    c.resend(rejected!);
    expect(c.statusOf(flow)).toEqual({ kind: "pending" });
    await settle();
    expect(c.statusOf(flow)).toEqual({ kind: "done" });
    expect(told).toHaveLength(1);
    stop();
    c.disconnect();
  });

  it("send the rejected commands of a flow again together, in the order they were sent", async () => {
    const { server, workspace, section, a } = await setup();
    const c = connectClient(server, "C", { latency: 0, grace: 0 });
    const target = { kind: "section", id: section };
    const first = { id: PieceId.generate(), text: "1" };
    const flow = c.submitFlow([
      { target, kind: "writeText", payload: { piece: first, after: null } },
      { target, kind: "writeText", payload: { piece: { id: PieceId.generate(), text: "2" }, after: { piece: first.id, offset: 0 } } },
    ]);
    await settle();
    expect(c.rejections().map((rejection) => rejection.flow)).toEqual([flow, flow]);

    a.submit({ kind: "access", id: workspace }, "grant", { user: "C", role: "editor" });
    await settle();
    c.resend(c.rejections()[1]!.id);
    expect(c.rejections()).toEqual([]);
    await settle();
    expect(c.rejections()).toEqual([]);
    expect(textOf(a, section)).toMatch(/^12Event Sourcing/);
    c.disconnect();
  });

  it("read a rejected command on a layer of its own, apart from the view commands build on", async () => {
    const { server, workspace, section, a } = await setup();
    a.submit({ kind: "access", id: workspace }, "grant", { user: "C", role: "viewer" });
    await settle();
    const c = connectClient(server, "C", { latency: 0, grace: 0 });
    const target = { kind: "section", id: section };
    c.retain(target);
    await settle();
    const referent = { kind: "referent", id: "r1" };
    c.submitFlow([
      { target: referent, kind: "create", payload: { id: "r1", kind: "topic", label: "R", parent: { kind: "workspace", id: workspace } } },
    ]);
    c.submit(target, "writeText", { piece: { id: PieceId.generate(), text: "C!" }, after: null });
    await settle();
    expect(textOf(c, section)).toMatch(/^Event Sourcing/);
    const read = c.read(target)!;
    expect(read.origin).toEqual({ kind: "fresh" });
    const shown = VisibleText.of((read.value as SectionState).placement, c.pieceText).map((char) => char.text).join("");
    expect(shown).toMatch(/^C!Event Sourcing/);
    expect(c.layers(target).at(-1)?.source?.layer).toBe("rejected");
    expect(c.read(referent)).toMatchObject({ value: { label: "R" }, origin: { kind: "rejected" } });

    c.discard(c.rejections()[0]!.id);
    expect(c.read(referent)).toBeUndefined();
    c.disconnect();
  });

  it("answer a query with the client's own pending link before the server lists it", async () => {
    const { section, a } = await setup();
    const query = { kind: "linksOfSection", section } as const;
    a.watch(query);
    await settle();
    const listed = a.answer(query)!;
    const [first] = VisibleText.of((a.view({ kind: "section", id: section }) as SectionState).placement, a.pieceText);
    a.setOnline(false);
    const id = "l-own";
    a.submit({ kind: "link", id }, "create", {
      id,
      kind: "refersTo",
      source: { kind: "text", section, start: first!.ref, end: first!.ref },
      target: { kind: "document", id: "d" },
    });
    expect(a.answer(query)).toEqual([...listed, id]);
    expect(a.read({ kind: "link", id })?.origin.kind).toBe("pending");
    a.setOnline(true);
  });

  it("tell a stream the server has caught them up with from one they only hold", async () => {
    const { server, section } = await setup();
    const c = connectClient(server, "A", { latency: 0, grace: 0 });
    const target = { kind: "section", id: section };
    const release = c.retain(target);
    await settle();
    expect(c.read(target)?.origin).toEqual({ kind: "fresh" });
    release();
    await settle();
    expect(c.read(target)?.origin).toEqual({ kind: "cache" });
    // Retained again, it shows what it holds as cached until the server says it has every event.
    c.retain(target);
    expect(c.read(target)?.origin).toEqual({ kind: "cache" });
    await settle();
    expect(c.read(target)?.origin).toEqual({ kind: "fresh" });
    c.disconnect();
  });

  it("keep the last answer of a query after its watch stops, as cached until the server answers it again", async () => {
    const { server, section } = await setup();
    const c = connectClient(server, "A", { latency: 0, grace: 0 });
    const query = { kind: "linksOfSection", section } as const;
    expect(c.answerOrigin(query)).toBeUndefined();
    const stop = c.watch(query);
    await settle();
    expect(c.answerOrigin(query)).toEqual({ kind: "fresh" });
    stop();
    await settle();
    expect(c.answer(query)).toHaveLength(1);
    expect(c.answerOrigin(query)).toEqual({ kind: "cache" });
    c.watch(query);
    expect(c.answerOrigin(query)).toEqual({ kind: "cache" });
    await settle();
    expect(c.answerOrigin(query)).toEqual({ kind: "fresh" });
    c.disconnect();
  });

  it("discard the rejected commands of a flow together", async () => {
    const { server, section } = await setup();
    const c = connectClient(server, "C", { latency: 0, grace: 0 });
    const target = { kind: "section", id: section };
    const step = () => ({ target, kind: "writeText", payload: { piece: { id: PieceId.generate(), text: "!" }, after: null } });
    c.submitFlow([step(), step()]);
    c.submit(target, "writeText", step().payload);
    await settle();
    expect(c.rejections()).toHaveLength(3);
    c.discard(c.rejections()[0]!.id);
    expect(c.rejections().map((rejection) => rejection.flow)).toEqual([undefined]);
    c.disconnect();
  });
});
