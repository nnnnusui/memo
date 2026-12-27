import { WorkspaceAccess } from "@/core/authz/Access";
import type { Role } from "@/core/authz/Role";
import { PieceId, WorkspaceId, type DocumentId, type ReferentId, type TextChunkId } from "@/core/domain/id";
import type { Piece } from "@/core/domain/model/Piece";
import { Actor } from "@/shared/core/es/Actor";
import { Command, type Target } from "@/shared/core/es/runtime/Command";
import { Annotate, type SelectedSpan, type Step } from "@/web/notes/Annotate";

import type { Server } from "./Server";
import { ReferentKind } from "@/core/domain/model/Vocabulary";

const label = "Event Sourcing";
const sentence = `${label} では、状態をイベントの列から組み立てる。コマンドは文字を ID で指すので、他の編集が先に受理されても意味が変わらない。`;
const details = "アプリケーションの状態を、状態そのものではなく、状態を変えたイベントの列として保存する設計。現在の状態はイベントを順に適用して組み立てる。履歴がそのまま残るので、過去の任意の時点の状態も再現できる。";

/** What `seedNote` stores, by ID, and the promise that resolves once it is all stored. */
export type Seeded = {
  workspace: WorkspaceId;
  memo: ReferentId;
  document: DocumentId;
  chunk: TextChunkId;
  stored: Promise<void>;
};

/**
 * Stores a sample learning note, written by the user `owner`: a workspace that `owner` owns, where each of `members`
 * holds its role, a memo in it whose text is the document of one text chunk, and a topic with details linked from the
 * text. The IDs are returned at once; the commands are sent in order and are stored by the time the promise resolves.
 */
export const seedNote = (server: Server, owner: string, members: Readonly<Record<string, Role>> = {}): Seeded => {
  const author = Actor.user(owner);
  const workspace = WorkspaceId.generate();
  const memo = Annotate.newMemo(workspace, { title: "Learning notes" });
  const { document, chunk } = memo;
  const piece: Piece = { id: PieceId.generate(), text: sentence };

  const send = async (target: Target, kind: string, payload: unknown) => {
    const result = await server.dispatch(target, Command.create(kind, payload), author);
    if (!result.ok) throw new Error(`Seeding failed at ${kind}: ${JSON.stringify(result.error)}`);
  };

  const stored = (async () => {
    await send({ kind: "workspace", id: workspace }, "create", { id: workspace, name: "Learning" });
    for (const [user, role] of Object.entries(members)) {
      await send({ kind: "access", id: WorkspaceAccess.of(workspace) }, "grant", { user, role });
    }
    const parent = { kind: "workspace", id: workspace } as const;
    for (const step of memo.steps) await send(step.target, step.kind, step.payload);
    await send({ kind: "textChunk", id: chunk }, "writeText", { piece, after: null });
    const topic = Annotate.referentWithDetails(ReferentKind.topic, label, parent);
    const start = { piece: piece.id, offset: 0 };
    const span = { chunk, start, end: { piece: piece.id, offset: label.length - 1 }, text: label };
    for (const step of [
      ...topic.steps,
      {
        target: { kind: "textChunk", id: topic.chunk },
        kind: "writeText",
        payload: { piece: { id: PieceId.generate(), text: details }, after: null },
      },
      ...Annotate.toExisting(span, topic.referent),
    ]) await send(step.target, step.kind, step.payload);
  })();

  return { workspace, memo: memo.memo, document, chunk, stored };
};

/** The span of the first `word` in `piece`, by code point offsets, in `chunk`. */
const spanOf = (chunk: TextChunkId, piece: Piece, word: string): SelectedSpan => {
  const chars = Array.from(piece.text);
  const words = Array.from(word);
  const start = chars.findIndex((_, at) => words.every((char, offset) => chars[at + offset] === char));
  if (start === -1) throw new Error(`「${word}」 is not in the seeded text`);
  return { chunk, start: { piece: piece.id, offset: start }, end: { piece: piece.id, offset: start + words.length - 1 }, text: word };
};

/**
 * Stores sample relations in `workspace` as the user `owner`: a family and a friend, whose relations are stated as the
 * details of 太郎 are annotated and between other referents, so the map draws a family tree over 血縁 and a chart of people
 * over every relation; and the OSI reference model with its layers, its field, and TCP/IP, which its details mention
 * with no relation, as a map of concepts. The layers are 部分 of the model, whose inverse is 全体; the inverse of 分野 is
 * left undefined, to show how a missing inverse is drawn.
 */
export const seedRelations = async (server: Server, owner: string, workspace: WorkspaceId): Promise<void> => {
  const author = Actor.user(owner);
  const parent = { kind: "workspace", id: workspace } as const;
  // The referents, each by steps that follow one another, then the relations between them, which need them all.
  const referents: Step[][] = [];
  const relations: Step[][] = [];
  const relation = (label: string): ReferentId => {
    const created = Annotate.newRelation(label, workspace);
    referents.push([...created.steps]);
    return created.relation;
  };
  const topic = (label: string, text?: string) => {
    const created = Annotate.referentWithDetails(ReferentKind.topic, label, parent);
    const piece: Piece | undefined = text === undefined ? undefined : { id: PieceId.generate(), text };
    referents.push([
      ...created.steps,
      ...(piece ? [{ target: { kind: "textChunk", id: created.chunk }, kind: "writeText", payload: { piece, after: null } }] : []),
    ]);
    return { id: created.referent, span: (word: string) => spanOf(created.chunk, piece!, word) };
  };

  const kin = relation("血縁");
  const parentOf = relation("親");
  const child = relation("子");
  const father = relation("父親");
  const mother = relation("母親");
  const sibling = relation("兄弟");
  const spouse = relation("配偶者");
  const friend = relation("友人");
  const part = relation("部分");
  const whole = relation("全体");
  const field = relation("分野");
  relations.push(
    [Annotate.defineBroader(father, parentOf)],
    [Annotate.defineBroader(mother, parentOf)],
    [Annotate.defineBroader(parentOf, kin)],
    [Annotate.defineBroader(child, kin)],
    [Annotate.defineBroader(sibling, kin)],
    [Annotate.defineInverse(parentOf, child)],
    [Annotate.defineInverse(sibling, sibling)],
    [Annotate.defineInverse(spouse, spouse)],
    [Annotate.defineInverse(friend, friend)],
    [Annotate.defineInverse(part, whole)],
  );

  const taro = topic("太郎", "父は一郎、母は花子。弟に次郎がいる。大学で知り合った健とは今も付き合いがある。");
  const ichiro = topic("一郎");
  const hanako = topic("花子");
  const jiro = topic("次郎");
  const ken = topic("健");
  const grandfather = topic("源一");
  relations.push(
    Annotate.toExisting(taro.span("一郎"), ichiro.id, undefined, { subject: taro.id, relation: father }),
    Annotate.toExisting(taro.span("花子"), hanako.id, undefined, { subject: taro.id, relation: mother }),
    Annotate.toExisting(taro.span("次郎"), jiro.id, undefined, { subject: taro.id, relation: sibling }),
    Annotate.toExisting(taro.span("健"), ken.id, undefined, { subject: taro.id, relation: friend }),
  );
  relations.push([Annotate.relate(ichiro.id, spouse, hanako.id)], [Annotate.relate(ichiro.id, father, grandfather.id)]);

  const osi = topic(
    "OSI参照モデル",
    "通信の機能を、アプリケーション層からトランスポート層、物理層までの7つの層に分けて考えるモデル。実際のネットワークでは TCP/IP が広く使われる。",
  );
  const application = topic("アプリケーション層");
  const transport = topic("トランスポート層");
  const physical = topic("物理層");
  const network = topic("ネットワーク技術");
  const tcpip = topic("TCP/IP");
  relations.push(
    Annotate.toExisting(osi.span("アプリケーション層"), application.id, undefined, { subject: osi.id, relation: part }),
    Annotate.toExisting(osi.span("トランスポート層"), transport.id, undefined, { subject: osi.id, relation: part }),
    Annotate.toExisting(osi.span("物理層"), physical.id, undefined, { subject: osi.id, relation: part }),
    Annotate.toExisting(osi.span("TCP/IP"), tcpip.id),
  );
  relations.push([Annotate.relate(osi.id, field, network.id)]);

  const run = async (steps: readonly Step[]): Promise<void> => {
    for (const step of steps) {
      const result = await server.dispatch(step.target, Command.create(step.kind, step.payload), author);
      if (!result.ok) throw new Error(`Seeding relations failed at ${step.kind}: ${JSON.stringify(result.error)}`);
    }
  };
  await Promise.all(referents.map(run));
  await Promise.all(relations.map(run));
};
