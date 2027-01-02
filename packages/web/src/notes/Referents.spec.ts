import { describe, expect, it } from "vitest";

import { Blocks, type DocumentState } from "@/core/domain/model/Document";
import type { DiscoveryQuery } from "@/core/domain/readModel/DiscoveryIndex";
import type { ReferentState } from "@/core/domain/model/Referent";
import type { ReferentKind } from "@/core/domain/model/Vocabulary";
import { AliasId, Details, PieceId, ReferentId, TextChunkId, WorkspaceId } from "@/core/domain/id";
import { Actor } from "@/shared/core/es/Actor";
import { Command, streamOf, type Target } from "@/shared/core/es/runtime/Command";
import { startLocalServer } from "@/server/LocalServer";
import { connectClient } from "@/web/sync/ClientSession";
import { settle, useVirtualTime } from "@/web/virtualTime";

import { Annotate, type SelectedSpan, type Step } from "./Annotate";
import { Referents } from "./Referents";

useVirtualTime();

const referentOf = (label: string, kind: ReferentKind = "topic", aliases: string[] = []): ReferentState => ({
  id: ReferentId.generate(),
  kind,
  label,
  aliases: Object.fromEntries(aliases.map((alias) => [AliasId.generate(), alias])),
  parent: { kind: "workspace", id: WorkspaceId.generate() },
  deleted: false,
}) as ReferentState;

describe("Referents.summarize", () => {
  it("keeps text up to the summary length, and cuts longer text with an ellipsis", () => {
    expect(Referents.summarize("  short  ")).toBe("short");
    expect(Referents.summarize("あ".repeat(80))).toBe("あ".repeat(80));
    expect(Referents.summarize("あ".repeat(81))).toBe(`${"あ".repeat(80)}…`);
  });

  it("counts code points, so a cut never splits a surrogate pair", () => {
    expect(Referents.summarize("😀😀😀", 2)).toBe("😀😀…");
  });
});

describe("Referents.candidates", () => {
  const sourcing = referentOf("Event Sourcing", "topic", ["ES"]);
  const event = referentOf("Event");
  const comment = referentOf("Event Sourcing", "comment");
  const memo = referentOf("Event Sourcing", "memo");
  const unrelated = referentOf("CQRS");
  const all = [event, comment, memo, unrelated, sourcing];

  it("puts exact matches of a label or an alias first, ignoring case, and leaves out comments and memos", () => {
    expect(Referents.candidates(all, "event sourcing").map((it) => it.id)).toEqual([sourcing.id, event.id]);
    expect(Referents.candidates(all, "es").map((it) => it.id)).toEqual([sourcing.id]);
  });

  it("finds labels that contain the span or are contained in it", () => {
    expect(Referents.candidates(all, "Event").map((it) => it.id)).toEqual([event.id, sourcing.id]);
    expect(Referents.candidates(all, "Event Sourcing では").map((it) => it.id)).toEqual([event.id, sourcing.id]);
  });

  it("finds nothing for a blank span", () => {
    expect(Referents.candidates(all, " ")).toEqual([]);
  });

  it("leaves out comments and memos, and finds relations, which are topics, unless the kinds to find are given", () => {
    const relation = { ...referentOf("Event Store"), asRelation: true } as const;
    expect(Referents.candidates([...all, relation], "Event").map((it) => it.id)).toEqual([event.id, sourcing.id, relation.id]);
    expect(Referents.candidates(all, "Event", { kinds: ["comment"] }).map((it) => it.id)).toEqual([comment.id]);
    expect(Referents.candidates(all, "Event", { kinds: ["memo"] }).map((it) => it.id)).toEqual([memo.id]);
  });
});

describe("Referents.search", () => {
  it("finds the candidates for the text, or every referent but comments and memos by label, up to the limit", () => {
    const b = referentOf("B");
    const a = referentOf("A", "topic", ["エー"]);
    const all = [b, referentOf("C", "comment"), referentOf("E", "memo"), { ...referentOf("D"), asRelation: true } as const, a];
    expect(Referents.search(all, "").map((it) => it.label)).toEqual(["A", "B", "D"]);
    expect(Referents.search(all, "エー").map((it) => it.label)).toEqual(["A"]);
    expect(Referents.search(all, "", 1).map((it) => it.label)).toEqual(["A"]);
  });
});

describe("Referents over a client session", () => {
  const setup = async () => {
    const server = startLocalServer();
    const session = connectClient(server, Actor.user("A"), { latency: 0, grace: 0 });
    const send = async (target: Target, kind: string, payload: unknown) => {
      const result = await server.dispatch(target, Command.create(kind, payload), Actor.user("A"));
      if (!result.ok) throw new Error(`${streamOf(target)} ${kind}: ${JSON.stringify(result.error)}`);
    };
    const run = async (steps: readonly Step[]) => {
      for (const step of steps) await send(step.target, step.kind, step.payload);
      await settle();
    };
    /** As the components that show `targets` do, and waits for their events. */
    const retain = async (...targets: Target[]) => {
      for (const target of targets) session.retain(target);
      await settle();
    };
    const ask = async (query: DiscoveryQuery) => {
      session.watch(query);
      await settle();
      return session.answer(query) ?? [];
    };
    const workspace = WorkspaceId.generate();
    const { document, chunk, steps: memo } = Annotate.newMemo(workspace, { title: "D" });
    const piece = { id: PieceId.generate(), text: "ES では状態をイベントから組み立てる" };
    await send({ kind: "workspace", id: workspace }, "create", { id: workspace, name: "W" });
    const parent = { kind: "workspace", id: workspace };
    for (const step of memo) await send(step.target, step.kind, step.payload);
    await send({ kind: "textChunk", id: chunk }, "writeText", { piece, after: null });
    const span: SelectedSpan = {
      chunk, start: { piece: piece.id, offset: 0 }, end: { piece: piece.id, offset: 1 }, text: "ES",
    };
    await settle();
    return { session, run, retain, ask, span, chunk, document, workspace, parent };
  };

  it("reads a comment's details, its mention and its mark, once the streams that show them are retained", async () => {
    const { session, run, retain, ask, span, chunk, document } = await setup();
    const steps = Annotate.comment(span, document, "あとで調べる");
    await run(steps);
    const comment = steps[0]!.target.id as ReferentId;
    expect(Referents.get(session, comment)).toBeUndefined();

    await retain({ kind: "referent", id: comment }, { kind: "textChunk", id: chunk });
    expect(Referents.get(session, comment)).toMatchObject({ kind: "comment", label: "ES" });

    const details = Details.of(comment);
    await retain({ kind: "document", id: details });
    const detailChunks = Blocks.chunksOf((session.view({ kind: "document", id: details }) as DocumentState).blocks);
    await retain(...detailChunks.map((id) => ({ kind: "textChunk", id })));
    expect(Referents.textOfChunks(session, detailChunks)).toBe("あとで調べる");

    const to = await ask({ kind: "linksTo", id: comment });
    await retain(...to.map((id) => ({ kind: "link", id })));
    const mention = Referents.linksOf(session, to).find(Referents.isMention)!;
    expect(Referents.mentionText(session, mention, [chunk])).toBe("ES");

    const onChunk = await ask({ kind: "linksOfChunk", chunk });
    await retain(...onChunk.map((id) => ({ kind: "link", id })));
    const marks = Referents.marks(Referents.linksOf(session, onChunk), Referents.placementOf(session, chunk), Referents.chars(session, chunk));
    expect(marks).toMatchObject([{ start: 0, end: 1, referent: comment }]);

    const remove = async (offset: number) => {
      const spans = [{ piece: span.start.piece, start: offset, end: offset + 1 }];
      await run([{ target: { kind: "textChunk", id: chunk }, kind: "removeRange", payload: { spans } }]);
    };
    await remove(0);
    expect(Referents.mentionText(session, mention, [chunk])).toBe("S");
    await remove(1);
    expect(Referents.mentionText(session, mention, [chunk])).toBeUndefined();
  });

  it("names a referent by its label, else by its derived name, else by what its kind is called", () => {
    expect(Referents.nameOf({ kind: "memo", label: "買い物" })).toBe("買い物");
    expect(Referents.nameOf({ kind: "memo" })).toBe("無題のメモ");
    expect(Referents.nameOf({ kind: "memo", derivedName: "牛乳と卵" })).toBe("牛乳と卵");
    expect(Referents.nameOf({ kind: "memo", label: "買い物", derivedName: "牛乳と卵" })).toBe("買い物");
    expect(Referents.nameOf({ kind: "section" })).toBe("無題のセクション");
  });

  it("finds the workspace of a chunk, through the comment its details describe", async () => {
    const { session, run, retain, span, chunk, document, workspace } = await setup();
    /** Until the chain stops growing, as the annotate panel does on each render. */
    const place = async (of: TextChunkId) => {
      for (let size = -1; size !== Referents.placeChain(session, of).length;) {
        size = Referents.placeChain(session, of).length;
        await retain(...Referents.placeChain(session, of));
      }
      return Referents.placeOf(session, of);
    };
    expect(await place(chunk)).toEqual({ document, workspace });
    const created = Annotate.comment(span, document, "あとで調べる");
    await run(created);
    const details = created[2]!.target.id as TextChunkId;
    expect(await place(details)).toEqual({ document: created[1]!.target.id, workspace });
    expect(await place(TextChunkId.generate())).toBeUndefined();
  });
});
