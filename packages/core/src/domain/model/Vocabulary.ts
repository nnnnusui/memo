import type { ReferentId } from "../id";

export const ReferentKind = { topic: "topic", comment: "comment", memo: "memo", section: "section" } as const;
export type ReferentKind = (typeof ReferentKind)[keyof typeof ReferentKind];

/**
 * `inverseOf` holds both ways, so one link is enough, and a symmetric relation, such as 兄弟, is a link from the relation
 * to itself. `subRelationOf` is from the narrower to the broader, such as 父親 to 親.
 */
export const LinkKind = {
  refersTo: "refersTo",
  relation: "relation",
  inverseOf: "inverseOf",
  subRelationOf: "subRelationOf",
} as const;
export type LinkKind = (typeof LinkKind)[keyof typeof LinkKind];

/** A block styled `heading` is the heading only first in a body. `list` and `quote` are kinds of lines. */
export const SystemStyle = { heading: "heading", list: "list", quote: "quote" } as const;
export type SystemStyle = (typeof SystemStyle)[keyof typeof SystemStyle];

export type StyleRef = { kind: "system"; name: SystemStyle } | { kind: "referent"; id: ReferentId };

export const StyleRef = {
  system: (name: SystemStyle): StyleRef => ({ kind: "system", name }),
  is: (style: StyleRef | undefined, name: SystemStyle): boolean => style?.kind === "system" && style.name === name,
  /**
   * @example
   *   StyleRef.key({ kind: "system", name: "list" }); // "system:list"
   */
  key: (style: StyleRef): string => (style.kind === "system" ? `system:${style.name}` : `referent:${style.id}`),
};
