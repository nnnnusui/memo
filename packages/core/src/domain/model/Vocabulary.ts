import type { ReferentId } from "../id";

/**
 * The kinds of referent, each of which the system treats apart: a closed set, so a kind is never an ID, and what users
 * add, such as relations and styles, is a referent instead.
 *
 * - `topic`: what a span is about, such as a term or a subject.
 * - `comment`: holds a comment in its details. Access control treats it apart: a commenter may create one, and its
 *   creator may change it.
 * - `memo`: a page of its workspace, whose details are its text, written as editors write a document; its heading
 *   block is its title, so it needs no label, and the spans in it state no relation from it.
 * - `section`: a part of a document, headed or not, such as a chapter or a break between scenes: its details are its
 *   body, embedded in the document it belongs to, its parent, whose roles it inherits.
 */
export const ReferentKind = { topic: "topic", comment: "comment", memo: "memo", section: "section" } as const;
export type ReferentKind = (typeof ReferentKind)[keyof typeof ReferentKind];

/**
 * The kinds of link, which the domain, access control and the read models rely on: a closed set, as which relation a
 * link states is its `relation`, a referent a user may rename or delete.
 *
 * - `refersTo`: from a span of text to the referent it is about. It states no relation: a `relation` link does.
 * - `relation`: between two referents, stating the relation it is labeled with, from its source to its target: the
 *   one place the relations of a pair are held. Only a link of this kind has a relation.
 * - `inverseOf`: between two relation referents, each the inverse of the other: 親 and 子. It holds both ways, so one
 *   link is enough, and a symmetric relation, such as 兄弟, is a link from the relation to itself.
 * - `subRelationOf`: from a relation referent to a broader one, such as 父親 to 親: every 父親 is a 親.
 */
export const LinkKind = {
  refersTo: "refersTo",
  relation: "relation",
  inverseOf: "inverseOf",
  subRelationOf: "subRelationOf",
} as const;
export type LinkKind = (typeof LinkKind)[keyof typeof LinkKind];

/**
 * The styles the system gives a meaning to. A block styled `heading` first in a body is its heading; `list` and `quote`
 * are kinds of lines.
 */
export const SystemStyle = { heading: "heading", list: "list", quote: "quote" } as const;
export type SystemStyle = (typeof SystemStyle)[keyof typeof SystemStyle];

/**
 * A style of a block or a line: one of the system's, or a referent of a user's vocabulary. The two are apart, so no
 * referent, whatever its ID, stands for a system style.
 */
export type StyleRef = { kind: "system"; name: SystemStyle } | { kind: "referent"; id: ReferentId };

export const StyleRef = {
  /** The system's style `name`. */
  system: (name: SystemStyle): StyleRef => ({ kind: "system", name }),
  /** Whether `style` is the system's style `name`. */
  is: (style: StyleRef | undefined, name: SystemStyle): boolean => style?.kind === "system" && style.name === name,
  /**
   * A string that names `style`, for a key or an attribute.
   * @example
   *   StyleRef.key({ kind: "system", name: "list" }); // "system:list"
   */
  key: (style: StyleRef): string => (style.kind === "system" ? `system:${style.name}` : `referent:${style.id}`),
};
