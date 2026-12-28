import { Id } from "@/shared/type/struct/Id";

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

const versionAt = 14;

const withVersion = (id: string, version: string): string =>
  `${id.slice(0, versionAt)}${version}${id.slice(versionAt + 1)}`;

/**
 * The ID of the one thing of a kind that belongs to another: a UUID v7 with its version digit made 8, the version for
 * formats of one's own, so that no generated ID takes it.
 */
export const DerivedId = {
  /** `id` is a UUID v7. */
  of: (id: string): string => withVersion(id, "8"),
  /** `undefined` for an ID that is not derived. */
  sourceOf: (derived: string): string | undefined => (derived[versionAt] === "8" ? withVersion(derived, "7") : undefined),
};

/**
 * @example
 *   Details.of(ReferentId.from("0195f3a1-7c2e-7a10-9b3d-1f2e3d4c5b6a")); // "0195f3a1-7c2e-8a10-9b3d-1f2e3d4c5b6a"
 *   Details.referentOf(Details.of(referent)); // referent
 */
export const Details = {
  of: (referent: ReferentId): DocumentId => DocumentId.from(DerivedId.of(referent)),
  /** `undefined` for an ID that is not one of details. */
  referentOf: (document: DocumentId): ReferentId | undefined => {
    const referent = DerivedId.sourceOf(document);
    return referent === undefined ? undefined : ReferentId.from(referent);
  },
};
