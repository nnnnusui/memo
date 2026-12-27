import { describe, expect, it, vi } from "vitest";

import { BlockId, PieceId } from "@/core/domain/id";
import { Actor } from "@/shared/core/es/Actor";
import { Command } from "@/shared/core/es/runtime/Command";
import { Annotate, type Step } from "@/web/notes/Annotate";

import { startLocalServer } from "@/server/LocalServer";
import { seedNote } from "./seed";

const setup = async () => {
  const server = startLocalServer();
  const seeded = seedNote(server, "A");
  await seeded.stored;
  const run = async (steps: readonly Step[]) => {
    for (const step of steps) {
      const result = await server.dispatch(step.target, Command.create(step.kind, step.payload), Actor.user("A"));
      if (!result.ok) throw new Error(`${step.kind}: ${JSON.stringify(result.error)}`);
    }
  };
  const deleted = (section: string) =>
    server.log().some((event) => event.stream === `referent:${section}` && event.kind === "deleted");
  return { server, run, deleted, ...seeded };
};

describe("a local server", () => {
  it("deletes a section once its embed leaves the document it belongs to, and keeps it for an embed elsewhere", async () => {
    const { run, deleted, document, workspace } = await setup();
    const { section, embed, steps } = Annotate.newSection(document, null);
    await run(steps);
    const other = Annotate.newMemo(workspace, { title: "Other" });
    const elsewhere = BlockId.generate();
    await run([...other.steps, {
      target: { kind: "document", id: other.document },
      kind: "addBlock",
      payload: { block: { id: elsewhere, kind: "embed", referent: section }, after: null },
    }]);

    await run([Annotate.removeBlock(other.document, elsewhere)]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(deleted(section)).toBe(false);

    await run([Annotate.removeBlock(document, embed)]);
    await vi.waitFor(() => expect(deleted(section)).toBe(true));
  });

  it("derives the name of a section from the first line of its body, and keeps it while the text further in changes", async () => {
    const { server, run, document } = await setup();
    const { section, chunk, steps } = Annotate.newSection(document, null);
    await run(steps);
    const write = (text: string, after: { piece: string; offset: number } | null) => {
      const piece = { id: PieceId.generate(), text };
      return { piece, step: { target: { kind: "textChunk", id: chunk }, kind: "writeText", payload: { piece, after } } };
    };
    const derived = () => server.log().filter((event) => event.stream === `referent:${section}` && event.kind === "nameDerived");
    const first = write("食品\n生鮮", null);
    await run([first.step]);
    await vi.waitFor(() => expect(derived().map((event) => event.payload)).toEqual([{ name: "食品" }]));
    await run([write("と魚", { piece: first.piece.id, offset: 4 }).step]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(derived()).toHaveLength(1);
  });
});
