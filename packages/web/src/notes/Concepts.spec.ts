import { describe, expect, it } from "vitest";

import type { EntityState } from "@/domain/entity/Entity";
import { AliasId, EntityId, PieceId, SectionId, type DocumentId } from "@/domain/id";
import { Command, streamOf, type Target } from "@/shared/core/es/runtime/Command";
import { startLocalServer } from "@/web/sync/LocalServer";
import { connectWorkspace } from "@/web/sync/Workspace";

import { Annotate, type SelectedSpan, type Step } from "./Annotate";
import { Concepts } from "./Concepts";

const settle = (ms = 20) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const entityOf = (label: string, kind = "term", aliases: string[] = []): EntityState => ({
  id: EntityId.generate(),
  kind,
  label,
  aliases: Object.fromEntries(aliases.map((alias) => [AliasId.generate(), alias])),
  deleted: false,
});

describe("Concepts.summarize", () => {
  it("keeps text up to the summary length, and cuts longer text with an ellipsis", () => {
    expect(Concepts.summarize("  short  ")).toBe("short");
    expect(Concepts.summarize("あ".repeat(80))).toBe("あ".repeat(80));
    expect(Concepts.summarize("あ".repeat(81))).toBe(`${"あ".repeat(80)}…`);
  });

  it("counts code points, so a cut never splits a surrogate pair", () => {
    expect(Concepts.summarize("😀😀😀", 2)).toBe("😀😀…");
  });
});

describe("Concepts.candidates", () => {
  const sourcing = entityOf("Event Sourcing", "term", ["ES"]);
  const event = entityOf("Event");
  const memo = entityOf("Event Sourcing", "memo");
  const unrelated = entityOf("CQRS");
  const all = [event, memo, unrelated, sourcing];

  it("puts exact matches of a label or an alias first, ignoring case, and leaves out memos", () => {
    expect(Concepts.candidates(all, "event sourcing").map((it) => it.id)).toEqual([sourcing.id, event.id]);
    expect(Concepts.candidates(all, "es").map((it) => it.id)).toEqual([sourcing.id]);
  });

  it("finds labels that contain the span or are contained in it", () => {
    expect(Concepts.candidates(all, "Event").map((it) => it.id)).toEqual([event.id, sourcing.id]);
    expect(Concepts.candidates(all, "Event Sourcing では").map((it) => it.id)).toEqual([event.id, sourcing.id]);
  });

  it("finds nothing for a blank span", () => {
    expect(Concepts.candidates(all, " ")).toEqual([]);
  });
});

describe("Concepts over a workspace", () => {
  const setup = async () => {
    const server = startLocalServer();
    const workspace = connectWorkspace(server, "A", { latency: 0 });
    const send = async (target: Target, kind: string, payload: unknown) => {
      const result = await server.dispatch(target, Command.create(kind, payload));
      if (!result.ok) throw new Error(`${streamOf(target)} ${kind}: ${JSON.stringify(result.error)}`);
    };
    const run = async (steps: readonly Step[]) => {
      for (const step of steps) await send(step.target, step.kind, step.payload);
      await settle();
    };
    const document = "doc" as DocumentId;
    const section = SectionId.generate();
    const piece = { id: PieceId.generate(), text: "ES では状態をイベントから組み立てる" };
    await send({ kind: "section", id: section }, "create", { id: section, document });
    await send({ kind: "section", id: section }, "writeText", { piece, after: null });
    const span: SelectedSpan = { start: { piece: piece.id, offset: 0 }, end: { piece: piece.id, offset: 1 }, text: "ES" };
    return { workspace, run, span, section };
  };

  it("reads a memo's details, its mention and its mark, after every command of the flow is accepted", async () => {
    const { workspace, run, span, section } = await setup();
    const steps = Annotate.memo(span, "あとで調べる");
    await run(steps);
    const memo = steps[0]!.target.id as EntityId;

    expect(Concepts.entity(workspace, memo)).toMatchObject({ kind: "memo", label: "ES" });
    expect(Concepts.detailsText(workspace, memo)).toBe("あとで調べる");
    expect(Concepts.mentions(workspace, memo).map((it) => it.text)).toEqual(["ES"]);
    const marks = Concepts.marks(workspace, Concepts.chars(workspace, section));
    expect(marks).toMatchObject([{ start: 0, end: 1, entity: memo }]);
  });

  it("finds no details for an entity without a describedBy link", async () => {
    const { workspace, run } = await setup();
    const id = EntityId.generate();
    await run([{ target: { kind: "entity", id }, kind: "create", payload: { id, kind: "term", label: "ES" } }]);
    expect(Concepts.details(workspace, id)).toBeUndefined();
    expect(Concepts.detailsText(workspace, id)).toBe("");
  });
});
