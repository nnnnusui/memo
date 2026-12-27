import { describe, expect, it } from "vitest";

import { Replica } from "@/shared/core/app/client/Replica";
import type { ReferentState } from "@/core/domain/model/Referent";
import { AliasId, BlockId, Details, DocumentId, LinkId, MoveId, PieceId, ReferentId, TextChunkId, WorkspaceId } from "@/core/domain/id";
import type { LinkState } from "@/core/domain/model/Link";
import { CrossChunkMove, type MoveState } from "@/core/domain/editing/CrossChunkMove";
import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import type { CharRef, Piece } from "@/core/domain/model/Piece";
import { PieceIndex } from "@/core/domain/editing/PieceIndex";

import { aggregates } from "@/core/app/common/aggregates";
import { AccessId, WorkspaceAccess, type AccessState } from "@/core/authz/Access";
import type { AssignmentState } from "@/core/authz/Assignment";
import { canRead } from "@/core/authz/Policy";
import { Actor } from "@/shared/core/es/Actor";
import { Command, type AnyCommand, type Target } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import { createAccessControl } from "./AccessControl";
import { createAssignmentIndex } from "./AssignmentIndex";
import { createCommandBus, createLoader, type DispatchResult } from "@/shared/core/app/server/CommandBus";
import { createMemoryEventStore } from "@/shared/core/infra/EventStore";
import { createProcessRunner } from "@/shared/core/app/server/ProcessRunner";

const user = Actor.user("alice");

const setup = () => {
  const store = createMemoryEventStore();
  const bus = createCommandBus({ store, aggregates });
  let pieces = PieceIndex.empty;
  const log: StoredEvent[] = [];
  store.subscribe((events) => {
    for (const event of events) pieces = PieceIndex.apply(pieces, event);
    log.push(...events);
  });

  const send = async (target: Target, kind: string, payload: unknown): Promise<StoredEvent[]> => {
    const result = await bus.dispatch(target, Command.create(kind, payload), user);
    if (!result.ok) throw new Error(JSON.stringify(result.error));
    return result.events;
  };
  const chunk = (id: TextChunkId): Target => ({ kind: "textChunk", id });
  const newChunk = async (): Promise<TextChunkId> => {
    const id = TextChunkId.generate();
    await send(chunk(id), "create", { id, document: DocumentId.generate() });
    return id;
  };
  const write = async (id: TextChunkId, text: string, after: CharRef | null): Promise<Piece> => {
    const piece = { id: PieceId.generate(), text };
    await send(chunk(id), "writeText", { piece, after });
    return piece;
  };
  const text = async (id: TextChunkId): Promise<string> => {
    const { state } = await bus.load(chunk(id));
    return PieceIndex.render(pieces, (state as TextChunkState).placement);
  };
  const renderWith = (state: unknown) => PieceIndex.render(pieces, (state as TextChunkState).placement);
  return { store, bus, log, send, chunk, newChunk, write, text, renderWith };
};

const at = (piece: Piece, offset: number): CharRef => ({ piece: piece.id, offset });

describe("chunk editing", () => {
  it("writes, removes and moves text", async () => {
    const t = setup();
    const id = await t.newChunk();
    const hello = await t.write(id, "Hello world", null);
    await t.write(id, ",", at(hello, 4));
    expect(await t.text(id)).toBe("Hello, world");

    await t.send(t.chunk(id), "removeRange", { from: at(hello, 0), to: at(hello, 4) });
    expect(await t.text(id)).toBe(", world");

    await t.send(t.chunk(id), "moveRange", { from: at(hello, 6), to: at(hello, 10), after: null });
    expect(await t.text(id)).toBe("world, ");
  });

  it("accepts an insert after a character that was removed concurrently", async () => {
    const t = setup();
    const id = await t.newChunk();
    const hello = await t.write(id, "Hello", null);
    await t.send(t.chunk(id), "removeRange", { from: at(hello, 2), to: at(hello, 4) });
    await t.write(id, "p!", at(hello, 2));
    expect(await t.text(id)).toBe("Hep!");
  });

  it("rejects editing a chunk that was never created", async () => {
    const t = setup();
    const result = await t.bus.dispatch(
      t.chunk(TextChunkId.generate()),
      Command.create("writeText", { piece: { id: PieceId.generate(), text: "x" }, after: null }),
      user,
    );
    expect(result).toMatchObject({ ok: false, error: { kind: "unsupportedCommand" } });
  });

  it("records the actor the bus is given, in place of the one the command names", async () => {
    const t = setup();
    const id = await t.newChunk();
    const command = Command.create("writeText", { piece: { id: PieceId.generate(), text: "x" }, after: null });
    const claimed = { ...command, metadata: { ...command.metadata, actor: Actor.user("mallory") } };
    const result = await t.bus.dispatch(t.chunk(id), claimed, user);
    expect(result).toMatchObject({ ok: true, events: [{ metadata: { actor: user } }] });
    expect(t.log.map((event) => event.metadata.actor)).toEqual([user, user]);
  });

  it("takes a command sent again with its idempotency key into effect once", async () => {
    const t = setup();
    const id = await t.newChunk();
    const command = Command.create("writeText", { piece: { id: PieceId.generate(), text: "once" }, after: null }, { idempotencyKey: "once" });
    const first = await t.bus.dispatch(t.chunk(id), command, user);
    const second = await t.bus.dispatch(t.chunk(id), command, user);
    expect(second).toEqual(first);
    expect((await t.bus.load(t.chunk(id))).facts.revision).toBe(2);
  });
});

describe("authorization", () => {
  it("asks authorize before anything else, and answers forbidden even for a command accepted before", async () => {
    const store = createMemoryEventStore();
    let allowed = true;
    const asked: unknown[] = [];
    const bus = createCommandBus({
      store,
      aggregates,
      authorize: async (request) => {
        asked.push(request.actor);
        return allowed ? { ok: true } : { ok: false, reason: "not yours" };
      },
    });
    const id = TextChunkId.generate();
    const command = Command.create("create", { id, document: DocumentId.generate() });
    expect(await bus.dispatch({ kind: "textChunk", id }, command, user)).toMatchObject({ ok: true });

    allowed = false;
    const retried = await bus.dispatch({ kind: "textChunk", id }, command, Actor.user("mallory"));
    expect(retried).toEqual({ ok: false, error: { kind: "forbidden", reason: "not yours" } });
    expect(asked).toEqual([user, Actor.user("mallory")]);
    expect(await store.read(`textChunk:${id}`)).toHaveLength(1);
  });
});

describe("concurrent clients", () => {
  /** A client: a replica of one text chunk, synced from the store and sending through the bus. */
  const client = async (t: ReturnType<typeof setup>, id: TextChunkId) => {
    // Catch up from the stream first, then follow new events.
    let replica = Replica.receive(aggregates.textChunk!, Replica.empty, await t.store.read(`textChunk:${id}`));
    t.store.subscribe((events) => {
      const own = events.filter((event) => event.stream === `textChunk:${id}`);
      if (own.length > 0) replica = Replica.receive(aggregates.textChunk!, replica, own);
    });
    return {
      /** Commits typed text: predicted at once, sent later by `flush`. */
      type: (text: string, after: CharRef | null): { piece: Piece; command: AnyCommand } => {
        const piece = { id: PieceId.generate(), text };
        const command = Command.create("writeText", { piece, after });
        replica = Replica.submit(replica, command);
        return { piece, command };
      },
      flush: async (command: AnyCommand): Promise<DispatchResult> => {
        const result = await t.bus.dispatch(t.chunk(id), command, user);
        if (!result.ok) replica = Replica.reject(replica, command.metadata.id);
        return result;
      },
      view: () => Replica.view(aggregates.textChunk!, replica),
      replica: () => replica,
    };
  };

  it("shows own text before confirmation and converges after", async () => {
    const t = setup();
    const id = await t.newChunk();
    const a = await client(t, id);
    const b = await client(t, id);
    const base = await t.write(id, "ab", null);

    const fromA = a.type("A", at(base, 0));
    const fromB = b.type("B", at(base, 0));
    // A's piece is not in the shared piece index until the server accepts it, so check the prediction by placement.
    expect((a.view() as TextChunkState).placement.some((entry) => entry.span.piece === fromA.piece.id)).toBe(true);

    await b.flush(fromB.command);
    await a.flush(fromA.command);

    const server = await t.text(id);
    expect(server).toBe("aABb");
    expect(t.renderWith(a.view())).toBe(server);
    expect(t.renderWith(b.view())).toBe(server);
    expect(a.replica().pending).toHaveLength(0);
  });

  it("drops a pending command that the server rejects", async () => {
    const t = setup();
    const id = await t.newChunk();
    const a = await client(t, id);
    const { command } = a.type("lost", { piece: PieceId.generate(), offset: 0 });
    const result = await a.flush(command);
    expect(result).toMatchObject({ ok: false, error: { kind: "rejected", error: { kind: "charNotFound" } } });
    expect(a.replica().pending).toHaveLength(0);
  });
});

describe("cross-chunk move", () => {
  const setupMove = () => {
    const t = setup();
    const runner = createProcessRunner<MoveState>({ feed: t.store, bus: t.bus, process: CrossChunkMove });
    return { ...t, runner };
  };

  it("carries the kinds of the moved lines to the target, keeping those of the lines that stay", async () => {
    const t = setupMove();
    const source = await t.newChunk();
    const target = await t.newChunk();
    const lines = await t.write(source, "a\nb\nc", null);
    await t.send(t.chunk(source), "styleLine", { at: at(lines, 1), style: { kind: "system", name: "list" } });
    await t.send(t.chunk(source), "styleLine", { at: at(lines, 3), style: { kind: "system", name: "quote" } });

    await t.send(t.chunk(source), "beginMoveOut", { moveId: MoveId.generate(), from: at(lines, 2), to: at(lines, 4), target, after: null });
    await t.runner.idle();

    const stateOf = async (id: TextChunkId) => (await t.bus.load(t.chunk(id))).state as TextChunkState;
    expect((await stateOf(target)).lineStyles).toEqual({ [`${lines.id}:3`]: { style: { kind: "system", name: "quote" } } });
    expect((await stateOf(source)).lineStyles).toEqual({ [`${lines.id}:1`]: { style: { kind: "system", name: "list" } } });
    await t.send(t.chunk(source), "unstyleLine", { at: at(lines, 1) });
    expect((await stateOf(source)).lineStyles).toEqual({});
    await expect(t.send(t.chunk(source), "unstyleLine", { at: at(lines, 1) })).rejects.toThrow("notStyled");
    await expect(t.send(t.chunk(source), "styleLine", { at: at(lines, 3), style: { kind: "system", name: "list" } })).rejects.toThrow("notVisible");
  });

  it("places the range in the target, then leaves forwarding tombstones in the source", async () => {
    const t = setupMove();
    const source = await t.newChunk();
    const target = await t.newChunk();
    const hello = await t.write(source, "Hello world", null);
    const there = await t.write(target, "There:", null);
    const moveId = MoveId.generate();

    await t.send(t.chunk(source), "beginMoveOut", {
      moveId,
      from: at(hello, 5),
      to: at(hello, 10),
      target,
      after: at(there, 5),
    });
    await t.runner.idle();

    expect(t.runner.get(moveId)?.phase).toBe("done");
    expect(await t.text(source)).toBe("Hello");
    expect(await t.text(target)).toBe("There: world");

    const placed = t.log.findIndex((event) => event.kind === "rangePlaced");
    const movedOut = t.log.findIndex((event) => event.kind === "rangeMovedOut");
    expect(placed).toBeLessThan(movedOut);
    expect(t.log[placed]?.metadata.actor).toEqual(Actor.system);
    expect(t.log.find((event) => event.kind === "moveOutBegun")?.metadata.actor).toEqual(user);

    const stale = await t.bus.dispatch(
      t.chunk(source),
      Command.create("writeText", { piece: { id: PieceId.generate(), text: "!" }, after: at(hello, 10) }),
      user,
    );
    expect(stale).toMatchObject({ ok: false, error: { error: { kind: "charMovedOut", to: target } } });
  });

  it("fails without touching the source when the target rejects the range", async () => {
    const t = setupMove();
    const source = await t.newChunk();
    const target = await t.newChunk();
    const hello = await t.write(source, "Hello", null);
    const moveId = MoveId.generate();

    await t.send(t.chunk(source), "beginMoveOut", {
      moveId,
      from: at(hello, 0),
      to: at(hello, 4),
      target,
      after: { piece: PieceId.generate(), offset: 0 },
    });
    await t.runner.idle();

    expect(t.runner.get(moveId)?.phase).toBe("failed");
    expect(await t.text(source)).toBe("Hello");
    expect(await t.text(target)).toBe("");
  });
});

describe("learning notes", () => {
  it("links a topic in the text to a referent through an alias", async () => {
    const t = setup();
    const id = await t.newChunk();
    const sentence = await t.write(id, "ESでは状態をイベントから組み立てる", null);

    const workspace = { kind: "workspace", id: WorkspaceId.generate() };
    const topic = ReferentId.generate();
    const alias = AliasId.generate();
    await t.send({ kind: "referent", id: topic }, "create", {
      id: topic, kind: "topic", label: "Event Sourcing", parent: workspace,
    });
    await t.send({ kind: "referent", id: topic }, "addAlias", { alias, text: "ES" });

    const mention = LinkId.generate();
    await t.send({ kind: "link", id: mention }, "create", {
      id: mention,
      kind: "refersTo",
      source: { kind: "text", chunk: id, start: at(sentence, 0), end: at(sentence, 1) },
      target: { kind: "referent", id: topic, alias },
    });

    const link = (await t.bus.load({ kind: "link", id: mention })).state as LinkState;
    const referent = (await t.bus.load({ kind: "referent", id: topic })).state as ReferentState;
    expect(link.target).toEqual({ kind: "referent", id: topic, alias });
    expect(referent.aliases[alias]).toBe("ES");

    // The anchor survives a move of the annotated text, since it refers to the piece, not to an offset in the chunk.
    await t.send(t.chunk(id), "moveRange", { from: at(sentence, 0), to: at(sentence, 3), after: at(sentence, 17) });
    expect(await t.text(id)).toBe("状態をイベントから組み立てるESでは");
    expect(link.source).toEqual({ kind: "text", chunk: id, start: at(sentence, 0), end: at(sentence, 1) });
  });
});

describe("domain checks", () => {
  it("rejects a text block of another document's chunk, and a link on text that is no longer shown", async () => {
    const t = setup();
    const id = await t.newChunk();
    const piece = await t.write(id, "ES", null);
    const other = DocumentId.generate();
    await t.send({ kind: "document", id: other }, "create", { id: other });
    const block = { id: BlockId.generate(), kind: "text", chunk: id };
    const added = await t.bus.dispatch({ kind: "document", id: other }, Command.create("addBlock", { block, after: null }), user);
    expect(added).toEqual({ ok: false, error: { kind: "rejected", error: { kind: "notInDocument", chunk: id } } });

    await t.send(t.chunk(id), "removeRange", { from: at(piece, 0), to: at(piece, 1) });
    const mention = LinkId.generate();
    const created = await t.bus.dispatch({ kind: "link", id: mention }, Command.create("create", {
      id: mention,
      kind: "refersTo",
      source: { kind: "text", chunk: id, start: at(piece, 0), end: at(piece, 1) },
      target: { kind: "referent", id: ReferentId.generate() },
    }), user);
    expect(created).toEqual({ ok: false, error: { kind: "rejected", error: { kind: "spanNotVisible", chunk: id } } });
  });
});

describe("access control", () => {
  it("accepts a commenter's comment with its details, and rejects the same commenter's text edit", async () => {
    const store = createMemoryEventStore();
    const load = createLoader({ store, aggregates });
    const index = createAssignmentIndex();
    store.subscribe((events) => {
      for (const event of events) index.apply(event);
    });
    const access = createAccessControl({ load, followersOf: index.followersOf });
    const bus = createCommandBus({ store, aggregates, load, authorize: access.authorize, effects: access.effects });
    const alice = Actor.user("alice");
    const bob = Actor.user("bob");
    const send = (actor: typeof alice) => async (target: Target, kind: string, payload: unknown) =>
      bus.dispatch(target, Command.create(kind, payload), actor);
    const reads = (actor: Actor, target: Target) => canRead({
      assignment: async (id) => (await bus.load({ kind: "assignment", id })).state as AssignmentState | undefined,
      access: async (id) => (await bus.load({ kind: "access", id })).state as AccessState | undefined,
    }, actor, target);
    const asAlice = send(alice);
    const asBob = send(bob);

    const workspace = WorkspaceId.generate();
    const memo = ReferentId.generate();
    const document = Details.of(memo);
    const chunk = TextChunkId.generate();
    const piece = { id: PieceId.generate(), text: "ESでは状態をイベントから組み立てる" };
    for (const [target, kind, payload] of [
      [{ kind: "workspace", id: workspace }, "create", { id: workspace, name: "Learning" }],
      [{ kind: "access", id: WorkspaceAccess.of(workspace) }, "grant", { user: "bob", role: "commenter" }],
      [{ kind: "referent", id: memo }, "create", {
        id: memo, kind: "memo", label: "Notes", parent: { kind: "workspace", id: workspace },
      }],
      [{ kind: "document", id: document }, "create", { id: document }],
      [{ kind: "textChunk", id: chunk }, "create", { id: chunk, document }],
      [{ kind: "textChunk", id: chunk }, "writeText", { piece, after: null }],
    ] as const) expect(await asAlice(target, kind, payload)).toMatchObject({ ok: true });

    const comment = ReferentId.generate();
    const details = Details.of(comment);
    const detailsChunk = TextChunkId.generate();
    const mention = LinkId.generate();
    for (const [target, kind, payload] of [
      [{ kind: "referent", id: comment }, "create", {
        id: comment, kind: "comment", label: "ES", parent: { kind: "document", id: document },
      }],
      [{ kind: "document", id: details }, "create", { id: details }],
      [{ kind: "textChunk", id: detailsChunk }, "create", { id: detailsChunk, document: details }],
      [{ kind: "document", id: details }, "addBlock", { block: { id: detailsChunk, kind: "text", chunk: detailsChunk }, after: null }],
      [{ kind: "textChunk", id: detailsChunk }, "writeText", { piece: { id: PieceId.generate(), text: "あとで" }, after: null }],
      [{ kind: "link", id: mention }, "create", {
        id: mention,
        kind: "refersTo",
        source: { kind: "text", chunk, start: { piece: piece.id, offset: 0 }, end: { piece: piece.id, offset: 1 } },
        target: { kind: "referent", id: comment },
      }],
    ] as const) expect(await asBob(target, kind, payload)).toMatchObject({ ok: true });

    const edit = await asBob({ kind: "textChunk", id: chunk }, "writeText", { piece: { id: PieceId.generate(), text: "!" }, after: null });
    expect(edit).toMatchObject({ ok: false, error: { kind: "forbidden", reason: { kind: "needsRole", role: "editor" } } });
    expect(await store.read(`textChunk:${chunk}`)).toHaveLength(2);

    // Another commenter passes access control on bob's comment, and its aggregate refuses them as not its creator.
    expect(await asAlice({ kind: "access", id: WorkspaceAccess.of(workspace) }, "grant", { user: "carol", role: "commenter" })).toMatchObject({ ok: true });
    const byCarol = await send(Actor.user("carol"))(
      { kind: "textChunk", id: detailsChunk }, "writeText", { piece: { id: PieceId.generate(), text: "!" }, after: null },
    );
    expect(byCarol).toEqual({ ok: false, error: { kind: "rejected", error: { kind: "notCreator" } } });

    // Given an access of its own, the memo and all that follows it are decided by that alone.
    const own = AccessId.generate();
    expect(await asAlice({ kind: "access", id: own }, "create", { workspace, owner: "alice" })).toMatchObject({ ok: true });
    expect(await asAlice({ kind: "assignment", id: memo }, "assign", { access: own })).toMatchObject({ ok: true });
    for (const id of [memo, document, chunk, comment, details, detailsChunk, mention]) {
      expect((await bus.load({ kind: "assignment", id })).state as AssignmentState).toMatchObject({ access: own });
    }
    expect(await reads(bob, { kind: "textChunk", id: chunk })).toBe(false);
    expect(await reads(bob, { kind: "workspace", id: workspace })).toBe(true);

    // What is created in the memo from then on is decided by its access too, whatever its creator holds elsewhere.
    expect(await asAlice({ kind: "access", id: own }, "grant", { user: "dave", role: "editor" })).toMatchObject({ ok: true });
    const later = TextChunkId.generate();
    expect(await send(Actor.user("dave"))({ kind: "textChunk", id: later }, "create", { id: later, document })).toMatchObject({ ok: true });
    expect(await reads(bob, { kind: "textChunk", id: later })).toBe(false);
  });
});
