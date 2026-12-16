import { createAccess, type AccessState as AnyAccessState } from "@/shared/core/authz/Access";

import type { Role } from "./Role";

export type { AccessError } from "@/shared/core/authz/Access";

/** The roles granted on one scope of this project, such as a workspace. */
export type AccessState = AnyAccessState<Role>;

/** The access aggregate of this project's roles, where an owner grants and revokes. */
export const Access = createAccess<Role>("owner");
