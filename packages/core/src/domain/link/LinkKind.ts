/**
 * The kinds of link the system gives a meaning to. A link may have another kind, as `kind` is free text, but these are
 * the ones the domain, access control and the read models rely on.
 */

/** A link from a referent to the document of its details. */
export const describedBy = "describedBy";

/** A link from a span of text to the referent it is about. It states no relation: a `relation` link does. */
export const refersTo = "refersTo";

/**
 * A link between two referents that states the relation it is labeled with, from its source to its target: the one
 * place the relations of a pair are held. Only a link of this kind has a relation.
 */
export const relation = "relation";

/**
 * A link between two relation referents, each the inverse of the other: 親 and 子. It holds both ways, so one link is
 * enough, and a symmetric relation, such as 兄弟, is a link from the relation to itself.
 */
export const inverseOf = "inverseOf";

/** A link from a relation referent to a broader one, such as 父親 to 親: every 父親 is a 親. */
export const subRelationOf = "subRelationOf";
