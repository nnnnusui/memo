import { describe, expect, it } from "vitest";

import { canRead } from "@/core/authz/Policy";
import { aggregates } from "@/core/app/common/aggregates";
import { DocumentId, LinkId, MoveId, PieceId, ReferentId, SectionId, WorkspaceId } from "@/core/domain/id";
import { CrossSectionMove } from "@/core/domain/move/CrossSectionMove";
import { Actor } from "@/shared/core/es/Actor";
import { Command, type Target } from "@/shared/core/es/runtime/Command";

import { startAccessControl } from "./AccessControl";
import { createCommandBus } from "@/shared/core/app/server/CommandBus";
import { createMemoryEventStore } from "@/shared/core/infra/EventStore";
import { createProcessRunner } from "@/shared/core/app/server/ProcessRunner";
import { startSubscriptionHub, type ServerMessage } from "./Subscriptions";

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** A server with a workspace that alice owns, a document in it, and two sections, `s` written and `t` empty. */
const setup = async () => {
  const store = createMemoryEventStore();
  const access = startAccessControl({ store, load: async (target) => (await bus.load(target)).state });
  const bus = createCommandBus({ store, aggregates, authorize: access.authorize, authorizationVersion: access.index });
  const hub = startSubscriptionHub({ store, canRead: (actor, target) => canRead(access.index(), actor, target) });
  const runner = createProcessRunner({ store, bus, process: CrossSectionMove });

  const alice = Actor.user("alice");
  const send = async (target: Target, kind: string, payload: unknown, actor = alice) => {
    const result = await bus.dispatch(target, Command.create(kind, payload), actor);
    if (!result.ok) throw new Error(JSON.stringify(result.error));
  };
  const workspace = WorkspaceId.generate();
  const memo = ReferentId.generate();
  const document = DocumentId.generate();
  const s = SectionId.generate();
  const t = SectionId.generate();
  const piece = { id: PieceId.generate(), text: "Hello" };
  await send({ kind: "workspace", id: workspace }, "create", { id: workspace, name: "W" });
  await send({ kind: "access", id: workspace }, "open", { scope: workspace, owner: "alice" });
  await send({ kind: "referent", id: memo }, "create", { id: memo, kind: "memo", label: "D", parent: { kind: "workspace", id: workspace } });
  await send({ kind: "document", id: document }, "create", { id: document, title: "D", parent: { kind: "referent", id: memo } });
  await send({ kind: "section", id: s }, "create", { id: s, document });
  await send({ kind: "section", id: s }, "writeText", { piece, after: null });
  await send({ kind: "section", id: t }, "create", { id: t, document });

  /** A connection of `user`, with the messages it has received. */
  const connect = (user: string) => {
    const received: ServerMessage[] = [];
    const connection = hub.connect(Actor.user(user), (message) => received.push(message));
    return { connection, received };
  };
  return { send, connect, runner, workspace, document, s, t, piece };
};

const versionsOf = (received: readonly ServerMessage[], stream: string) =>
  received.flatMap((message) => (message.kind === "events" && message.stream === stream ? message.events : []))
    .map((event) => event.version);

describe("subscription hub", () => {
  it("sends the subscribed streams only, from the version the client has, then each new event", async () => {
    const t = await setup();
    const a = t.connect("alice");
    a.connection.subscribe([{ stream: `section:${t.s}`, after: 1 }]);
    await settle();
    expect(versionsOf(a.received, `section:${t.s}`)).toEqual([2]);
    expect(versionsOf(a.received, `section:${t.t}`)).toEqual([]);

    await t.send({ kind: "section", id: t.s }, "writeText", { piece: { id: PieceId.generate(), text: "!" }, after: null });
    await settle();
    expect(versionsOf(a.received, `section:${t.s}`)).toEqual([2, 3]);

    a.connection.unsubscribe([`section:${t.s}`]);
    await t.send({ kind: "section", id: t.s }, "writeText", { piece: { id: PieceId.generate(), text: "?" }, after: null });
    await settle();
    expect(versionsOf(a.received, `section:${t.s}`)).toEqual([2, 3]);
  });

  it("tells a client that already has every event of a stream that it has caught up, once per subscription", async () => {
    const t = await setup();
    const a = t.connect("alice");
    const stream = `section:${t.s}`;
    const caughtUp = () => a.received.filter((message) => message.kind === "events" && message.stream === stream && message.events.length === 0);
    a.connection.subscribe([{ stream, after: 2 }]);
    await settle();
    expect(caughtUp()).toHaveLength(1);
    await t.send({ kind: "section", id: t.t }, "writeText", { piece: { id: PieceId.generate(), text: "!" }, after: null });
    await settle();
    expect(caughtUp()).toHaveLength(1);

    a.connection.unsubscribe([stream]);
    a.connection.subscribe([{ stream, after: 2 }]);
    await settle();
    expect(caughtUp()).toHaveLength(2);
  });

  it("withholds a stream until the actor may read it, then sends it from where it stopped", async () => {
    const t = await setup();
    const b = t.connect("bob");
    b.connection.subscribe([{ stream: `section:${t.s}`, after: 0 }]);
    await settle();
    expect(versionsOf(b.received, `section:${t.s}`)).toEqual([]);

    await t.send({ kind: "access", id: t.workspace }, "grant", { user: "bob", role: "viewer" });
    await settle();
    expect(versionsOf(b.received, `section:${t.s}`)).toEqual([1, 2]);

    await t.send({ kind: "access", id: t.workspace }, "revoke", { user: "bob" });
    await t.send({ kind: "section", id: t.s }, "writeText", { piece: { id: PieceId.generate(), text: "!" }, after: null });
    await settle();
    expect(versionsOf(b.received, `section:${t.s}`)).toEqual([1, 2]);
  });

  it("tells a reader whose role is revoked to forget the stream, and sends it from the first event once they may read again", async () => {
    const t = await setup();
    await t.send({ kind: "access", id: t.workspace }, "grant", { user: "bob", role: "viewer" });
    const b = t.connect("bob");
    const stream = `section:${t.s}`;
    b.connection.subscribe([
      { stream, after: 0 },
      { stream: `section:${t.t}`, after: 0 },
      { stream: `section:${SectionId.generate()}`, after: 0 },
    ]);
    await settle();

    await t.send({ kind: "access", id: t.workspace }, "revoke", { user: "bob" });
    await settle();
    const forgotten = b.received.filter((message) => message.kind === "forget").map((message) => message.stream);
    // Both sections had been sent; the stream that has no events yet had not, so it is not forgotten.
    expect(forgotten.sort()).toEqual([stream, `section:${t.t}`].sort());

    b.received.length = 0;
    await t.send({ kind: "access", id: t.workspace }, "grant", { user: "bob", role: "viewer" });
    await settle();
    expect(versionsOf(b.received, stream)).toEqual([1, 2]);
  });

  it("answers a watched query, and again when the answer changes", async () => {
    const t = await setup();
    const a = t.connect("alice");
    a.connection.watch("w1", { kind: "linksOfSection", section: t.s });
    const link = LinkId.generate();
    const source = { kind: "text", section: t.s, start: { piece: t.piece.id, offset: 0 }, end: { piece: t.piece.id, offset: 1 } };
    await t.send({ kind: "link", id: link }, "create", { id: link, kind: "mark", source, target: { kind: "document", id: t.document } });
    await t.send({ kind: "section", id: t.s }, "writeText", { piece: { id: PieceId.generate(), text: "!" }, after: null });
    await settle();
    const answers = a.received.filter((message) => message.kind === "answer");
    expect(answers).toEqual([{ kind: "answer", watch: "w1", ids: [] }, { kind: "answer", watch: "w1", ids: [link] }]);

    const eve = t.connect("eve");
    eve.connection.watch("w1", { kind: "linksOfSection", section: t.s });
    expect(eve.received).toEqual([{ kind: "answer", watch: "w1", ids: [] }]);
  });

  it("sends the text of the pieces a move places, since they were written in another section", async () => {
    const t = await setup();
    const a = t.connect("alice");
    a.connection.subscribe([{ stream: `section:${t.t}`, after: 1 }]);
    await t.send({ kind: "section", id: t.s }, "beginMoveOut", {
      moveId: MoveId.generate(),
      from: { piece: t.piece.id, offset: 0 },
      to: { piece: t.piece.id, offset: 4 },
      target: t.t,
      after: null,
    });
    await t.runner.idle();
    await settle();
    const placed = a.received.find((message) => message.kind === "events" && message.stream === `section:${t.t}` && message.events.length > 0);
    expect(placed).toMatchObject({ kind: "events", pieces: { [t.piece.id]: "Hello" } });
  });
});
