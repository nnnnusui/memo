import { DocumentId, EntityId, LinkId, PieceId, SectionId } from "@/domain/id";
import type { Piece } from "@/domain/text/Piece";
import { Command, type Target } from "@/shared/core/es/runtime/Command";

import type { LocalServer } from "./LocalServer";

const term = "Event Sourcing";
const sentence = `${term} では、状態をイベントの列から組み立てる。コマンドは文字を ID で指すので、他の編集が先に受理されても意味が変わらない。`;

/**
 * Stores a sample learning note: a document with one section, its text, and a term linked from the text. The IDs
 * are returned at once; the commands are sent in order and are stored by the time the promise resolves.
 */
export const seedNote = (server: LocalServer): { document: DocumentId; section: SectionId; stored: Promise<void> } => {
  const document = DocumentId.generate();
  const section = SectionId.generate();
  const entity = EntityId.generate();
  const link = LinkId.generate();
  const piece: Piece = { id: PieceId.generate(), text: sentence };

  const send = async (target: Target, kind: string, payload: unknown) => {
    const result = await server.dispatch(target, Command.create(kind, payload));
    if (!result.ok) throw new Error(`Seeding failed at ${kind}: ${JSON.stringify(result.error)}`);
  };

  const stored = (async () => {
    await send({ kind: "document", id: document }, "create", { id: document, title: "Learning notes" });
    await send({ kind: "section", id: section }, "create", { id: section, document });
    await send({ kind: "document", id: document }, "addSection", { section, after: null });
    await send({ kind: "section", id: section }, "writeText", { piece, after: null });
    await send({ kind: "entity", id: entity }, "create", { id: entity, kind: "term", label: term });
    await send({ kind: "link", id: link }, "create", {
      id: link,
      kind: "refersTo",
      source: { kind: "text", start: { piece: piece.id, offset: 0 }, end: { piece: piece.id, offset: term.length - 1 } },
      target: { kind: "entity", id: entity },
    });
  })();

  return { document, section, stored };
};
