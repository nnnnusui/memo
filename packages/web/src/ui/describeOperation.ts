import type { LinkState } from "@/core/domain/model/Link";
import { LinkKind, ReferentKind } from "@/core/domain/model/Vocabulary";
import type { Rejection } from "@/web/sync/ClientSession";

/** By `aggregate.kind`, for the commands named by their kind alone. */
const byCommand: Readonly<Record<string, string>> = {
  "referent.rename": "名前の変更",
  "referent.addAlias": "別名の追加",
  "referent.removeAlias": "別名の削除",
  "referent.promote": "トピックにする",
  "referent.markAsRelation": "関係として使う",
  "referent.unmarkAsRelation": "関係として使うのをやめる",
  "referent.delete": "参照先の削除",
  "referent.restore": "参照先の復元",
  "referent.unlabel": "名前を外す",
  "referent.deleteAsPartOf": "セクションの削除",
  "referent.restoreAsPartOf": "セクションの復元",
  "link.relabel": "関係の変更",
  "link.retarget": "注釈の付け替え",
  "link.restore": "注釈の復元",
  "link.resource": "注釈の範囲の変更",
  "textChunk.create": "テキストチャンクの作成",
  "textChunk.writeText": "テキストの入力",
  "textChunk.removeRange": "テキストの削除",
  "textChunk.restoreRange": "テキストの復元",
  "textChunk.beginMoveOut": "テキストの移動",
  "document.create": "文書の作成",
  "document.addBlock": "ブロックの追加",
  "document.restoreBlock": "ブロックの復元",
  "document.styleBlock": "ブロックのスタイルの変更",
  "document.moveBlock": "ブロックの移動",
  "document.removeBlock": "ブロックの削除",
  "document.moveBlockIn": "ブロックの移動",
  "document.moveBlockOut": "ブロックの移動",
  "workspace.create": "ワークスペースの作成",
  "workspace.rename": "ワークスペース名の変更",
  "access.create": "権限の作成",
  "access.grant": "権限の付与",
  "access.revoke": "権限の取り消し",
  "access.grantGroup": "グループへの権限の付与",
  "access.revokeGroup": "グループの権限の取り消し",
  "assignment.assign": "権限の割り当て",
};

const byLinkKind: Readonly<Record<LinkKind, { create: string; delete: string }>> = {
  [LinkKind.refersTo]: { create: "注釈", delete: "注釈の削除" },
  [LinkKind.relation]: { create: "関係の追加", delete: "関係の削除" },
  [LinkKind.inverseOf]: { create: "逆関係の定義", delete: "逆関係の削除" },
  [LinkKind.subRelationOf]: { create: "上位関係の定義", delete: "上位関係の削除" },
};

/**
 * `link` is the state of the link that it is on, if any, by whose kind creating and deleting it are named. An
 * unknown command is named `aggregate.kind`.
 * @example
 *   describeOperation(rejection); // "関係として使う"
 */
export const describeOperation = ({ target, command }: Pick<Rejection, "target"> & { command: Pick<Rejection["command"], "kind" | "payload"> }, link?: LinkState): string => {
  const key = `${target.kind}.${command.kind}`;
  if (key === "referent.create") {
    const kind = (command.payload as { kind?: string }).kind;
    if (kind === ReferentKind.memo) return "メモの作成";
    return kind === ReferentKind.comment ? "コメントの追加" : "参照先の作成";
  }
  if (target.kind === "link" && (command.kind === "create" || command.kind === "delete")) {
    const kind = command.kind === "create" ? (command.payload as { kind?: string }).kind : link?.kind;
    return (kind === undefined ? undefined : byLinkKind[kind as LinkKind]?.[command.kind]) ?? (command.kind === "create" ? "リンクの作成" : "リンクの削除");
  }
  return byCommand[key] ?? key;
};
