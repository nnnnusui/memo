import type { Role } from "@/core/domain/access/Role";
import { DocumentId, PieceId, SectionId, WorkspaceId } from "@/core/domain/id";
import { topicKind } from "@/core/domain/referent/Referent";
import type { Piece } from "@/core/domain/text/Piece";
import { Actor } from "@/shared/core/es/Actor";
import { Command, type Target } from "@/shared/core/es/runtime/Command";
import { Annotate } from "@/web/notes/Annotate";

import type { LocalServer } from "./LocalServer";

const label = "Event Sourcing";
const sentence = `${label} では、状態をイベントの列から組み立てる。コマンドは文字を ID で指すので、他の編集が先に受理されても意味が変わらない。`;
const details = "アプリケーションの状態を、状態そのものではなく、状態を変えたイベントの列として保存する設計。現在の状態はイベントを順に適用して組み立てる。履歴がそのまま残るので、過去の任意の時点の状態も再現できる。";

/** What `seedNote` stores, by ID, and the promise that resolves once it is all stored. */
export type Seeded = { workspace: WorkspaceId; document: DocumentId; section: SectionId; stored: Promise<void> };

/**
 * Stores a sample learning note, written by the user `owner`: a workspace that `owner` owns, where each of `members`
 * holds its role, a document in it with one section, its text, and a topic with details linked from the text. The IDs are returned at once; the commands are sent
 * in order and are stored by the time the promise resolves.
 */
export const seedNote = (server: LocalServer, owner: string, members: Readonly<Record<string, Role>> = {}): Seeded => {
  const author = Actor.user(owner);
  const workspace = WorkspaceId.generate();
  const document = DocumentId.generate();
  const section = SectionId.generate();
  const piece: Piece = { id: PieceId.generate(), text: sentence };

  const send = async (target: Target, kind: string, payload: unknown) => {
    const result = await server.dispatch(target, Command.create(kind, payload), author);
    if (!result.ok) throw new Error(`Seeding failed at ${kind}: ${JSON.stringify(result.error)}`);
  };

  const stored = (async () => {
    await send({ kind: "workspace", id: workspace }, "create", { id: workspace, name: "Learning" });
    await send({ kind: "access", id: workspace }, "open", { scope: workspace, owner });
    for (const [user, role] of Object.entries(members)) {
      await send({ kind: "access", id: workspace }, "grant", { user, role });
    }
    const parent = { kind: "workspace", id: workspace } as const;
    await send({ kind: "document", id: document }, "create", { id: document, title: "Learning notes", parent });
    await send({ kind: "section", id: section }, "create", { id: section, document });
    await send({ kind: "document", id: document }, "addSection", { section, after: null });
    await send({ kind: "section", id: section }, "writeText", { piece, after: null });
    const topic = Annotate.referentWithDetails(topicKind, label, parent);
    const start = { piece: piece.id, offset: 0 };
    const span = { section, start, end: { piece: piece.id, offset: label.length - 1 }, text: label };
    for (const step of [
      ...topic.steps,
      {
        target: { kind: "section", id: topic.section },
        kind: "writeText",
        payload: { piece: { id: PieceId.generate(), text: details }, after: null },
      },
      ...Annotate.toExisting(span, topic.referent),
    ]) await send(step.target, step.kind, step.payload);
  })();

  return { workspace, document, section, stored };
};
