import { createAccess, type AccessState as AnyAccessState } from "@/shared/core/authz/Access";

import type { Role } from "./Role";

export type { AccessError } from "@/shared/core/authz/Access";

/** What the rules read of an ID besides its place in the tree: the kind of a referent. */
export type AccessAttributes = { referentKind: string };

/** The access of one ID of this project: its parent, its attributes, and the roles granted on it once opened. */
export type AccessState = AnyAccessState<Role, AccessAttributes>;

/** The access aggregate of this project's roles, where an owner grants and revokes. */
export const Access = createAccess<Role, AccessAttributes>("owner");
