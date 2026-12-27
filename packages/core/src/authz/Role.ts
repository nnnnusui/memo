import { RoleLadder } from "@/shared/core/authz/RoleLadder";

/**
 * What an actor may do on the IDs an access decides. Each role includes the ones before it:
 *
 * - `viewer` reads.
 * - `commenter` adds comments, and changes or removes their own.
 * - `annotator` creates and changes annotations and referents of any kind.
 * - `editor` edits the text of documents.
 * - `owner` grants and revokes roles.
 */
export type Role = "viewer" | "commenter" | "annotator" | "editor" | "owner";

export const Role = RoleLadder.of<Role>(["viewer", "commenter", "annotator", "editor", "owner"]);
