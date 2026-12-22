import { ReferentId } from "../id";

/**
 * The styles the system gives a meaning to, by IDs of their own, as `LinkKind` names the kinds of link it relies on:
 * a style is a referent ID, so a user's vocabulary may add any other, but these are not referents of a workspace, so
 * renaming or deleting one there cannot break what they mean. A block styled `heading` first in a body is its
 * heading; `list` and `quote` are kinds of lines.
 */
export const headingStyle = ReferentId.from("heading");
export const listStyle = ReferentId.from("list");
export const quoteStyle = ReferentId.from("quote");
