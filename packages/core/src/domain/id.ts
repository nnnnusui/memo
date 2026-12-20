import { Id } from "@/shared/type/struct/Id";

/** IDs of the domain. Each kind is branded, so one kind cannot be passed where another is expected. */
export const TextChunkId = Id.define("TextChunkId");
export type TextChunkId = typeof TextChunkId.type;

export const DocumentId = Id.define("DocumentId");
export type DocumentId = typeof DocumentId.type;

export const ReferentId = Id.define("ReferentId");
export type ReferentId = typeof ReferentId.type;

export const AliasId = Id.define("AliasId");
export type AliasId = typeof AliasId.type;

export const LinkId = Id.define("LinkId");
export type LinkId = typeof LinkId.type;

export const PieceId = Id.define("PieceId");
export type PieceId = typeof PieceId.type;

export const MoveId = Id.define("MoveId");
export type MoveId = typeof MoveId.type;

export const WorkspaceId = Id.define("WorkspaceId");
export type WorkspaceId = typeof WorkspaceId.type;

export const BlockId = Id.define("BlockId");
export type BlockId = typeof BlockId.type;
