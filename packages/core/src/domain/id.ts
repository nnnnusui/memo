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

/** Where the version digit is in a UUID: the first of its third group. */
const versionAt = 14;

const withVersion = (id: string, version: string): string =>
  `${id.slice(0, versionAt)}${version}${id.slice(versionAt + 1)}`;

/**
 * The ID the system derives from another, for the one thing of a kind that belongs to it: the other's UUID v7 with its
 * version digit made 8, the version for formats of one's own, so either is found from the other and no generated ID
 * takes it.
 */
export const DerivedId = {
  /** The ID derived from `id`, a UUID v7. */
  of: (id: string): string => withVersion(id, "8"),
  /** The ID `derived` is derived from, or `undefined` for one that is not derived. */
  sourceOf: (derived: string): string | undefined => (derived[versionAt] === "8" ? withVersion(derived, "7") : undefined),
};

/**
 * The one document that holds the details of each referent, whose ID `DerivedId` derives from the referent's, so the
 * referent and its details name each other without either holding the other's ID, and no other document can take it. Every referent may have details;
 * whether it has them is whether that document exists.
 * @example
 *   Details.of(ReferentId.from("0195f3a1-7c2e-7a10-9b3d-1f2e3d4c5b6a")); // "0195f3a1-7c2e-8a10-9b3d-1f2e3d4c5b6a"
 *   Details.referentOf(Details.of(referent)); // referent
 */
export const Details = {
  /** The ID of the document of `referent`'s details. `referent` is a UUID v7, as every referent ID is. */
  of: (referent: ReferentId): DocumentId => DocumentId.from(DerivedId.of(referent)),
  /** The referent whose details `document` holds, or `undefined` for an ID that is not one of details. */
  referentOf: (document: DocumentId): ReferentId | undefined => {
    const referent = DerivedId.sourceOf(document);
    return referent === undefined ? undefined : ReferentId.from(referent);
  },
};
