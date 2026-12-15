import { describe, expect, it } from "vitest";

import type { ReferentState } from "@/domain/referent/Referent";
import { AliasId, DocumentId, PieceId, ReferentId, SectionId, WorkspaceId } from "@/domain/id";
import { Actor } from "@/shared/core/es/Actor";
import { Command, streamOf, type Target } from "@/shared/core/es/runtime/Command";
import { startLocalServer } from "@/web/sync/LocalServer";
import { connectClient } from "@/web/sync/ClientSession";

import { Annotate, type SelectedSpan, type Step } from "./Annotate";
import { Referents } from "./Referents";

const settle = (ms = 20) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const referentOf = (label: string, kind = "topic", aliases: string[] = []): ReferentState => ({
  id: ReferentId.generate(),
  kind,
  label,
  aliases: Object.fromEntries(aliases.map((alias) => [AliasId.generate(), alias])),
  parent: { kind: "workspace", id: WorkspaceId.generate() },
  deleted: false,
});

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
  const unrelated = referentOf("CQRS");
  const all = [event, comment, unrelated, sourcing];

  it("puts exact matches of a label or an alias first, ignoring case, and leaves out comments", () => {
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
});

describe("Referents over a client session", () => {
  const setup = async () => {
    const server = startLocalServer();
    const session = connectClient(server, "A", { latency: 0 });
    const send = async (target: Target, kind: string, payload: unknown) => {
      const result = await server.dispatch(target, Command.create(kind, payload), Actor.user("A"));
      if (!result.ok) throw new Error(`${streamOf(target)} ${kind}: ${JSON.stringify(result.error)}`);
    };
    const run = async (steps: readonly Step[]) => {
      for (const step of steps) await send(step.target, step.kind, step.payload);
      await settle();
    };
    const workspace = WorkspaceId.generate();
    const document = DocumentId.generate();
    const section = SectionId.generate();
    const piece = { id: PieceId.generate(), text: "ES では状態をイベントから組み立てる" };
    await send({ kind: "workspace", id: workspace }, "create", { id: workspace, name: "W" });
    await send({ kind: "access", id: workspace }, "open", { scope: workspace, owner: "A" });
    const parent = { kind: "workspace", id: workspace };
    await send({ kind: "document", id: document }, "create", { id: document, title: "D", parent });
    await send({ kind: "section", id: section }, "create", { id: section, document });
    await send({ kind: "section", id: section }, "writeText", { piece, after: null });
    const span: SelectedSpan = {
      section, start: { piece: piece.id, offset: 0 }, end: { piece: piece.id, offset: 1 }, text: "ES",
    };
    await settle();
    return { session, run, span, section, document, workspace, parent };
  };

  it("reads a comment's details, its mention and its mark, after every command of the flow is accepted", async () => {
    const { session, run, span, section, document } = await setup();
    const steps = Annotate.comment(span, document, "あとで調べる");
    await run(steps);
    const comment = steps[0]!.target.id as ReferentId;

    expect(Referents.get(session, comment)).toMatchObject({ kind: "comment", label: "ES" });
    expect(Referents.detailsText(session, comment)).toBe("あとで調べる");
    expect(Referents.mentions(session, comment).map((it) => it.text)).toEqual(["ES"]);
    const marks = Referents.marks(session, Referents.chars(session, section));
    expect(marks).toMatchObject([{ start: 0, end: 1, referent: comment }]);
  });

  it("finds no details for a referent without a describedBy link", async () => {
    const { session, run, parent } = await setup();
    const id = ReferentId.generate();
    await run([{ target: { kind: "referent", id }, kind: "create", payload: { id, kind: "topic", label: "ES", parent } }]);
    expect(Referents.details(session, id)).toBeUndefined();
    expect(Referents.detailsText(session, id)).toBe("");
  });

  it("finds the workspace of a section, through the comment its details describe", async () => {
    const { session, run, span, section, document, workspace } = await setup();
    expect(Referents.placeOf(session, section)).toEqual({ document, workspace });
    const created = Annotate.comment(span, document, "あとで調べる");
    await run(created);
    const details = created[2]!.target.id as SectionId;
    expect(Referents.placeOf(session, details)).toEqual({ document: created[1]!.target.id, workspace });
    expect(Referents.placeOf(session, SectionId.generate())).toBeUndefined();
  });
});
