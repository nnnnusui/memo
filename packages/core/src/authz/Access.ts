import { AccessId, createAccess, type AccessState as AnyAccessState } from "@/shared/core/authz/Access";

import { DerivedId, type WorkspaceId } from "@/core/domain/id";

import type { Role } from "./Role";

export { AccessId, type AccessError } from "@/shared/core/authz/Access";

/** The grants shared by the IDs whose assignments name the access: what a user calls a permission tag. */
export type AccessState = AnyAccessState<Role>;

/** The access aggregate of this project's roles, where an owner grants and revokes. */
export const Access = createAccess<Role>("owner");

/**
 * The access a workspace is created with, whose ID is derived from the workspace's, so the effect that creates it names
 * the same one each time. The workspace may be assigned another later, so which one decides it now is told by its
 * assignment, not by this.
 */
export const WorkspaceAccess = {
  of: (workspace: WorkspaceId): AccessId => AccessId.from(DerivedId.of(workspace)),
  /** Whether `access` is an ID only the system creates an access of. */
  is: (access: string): boolean => DerivedId.sourceOf(access) !== undefined,
};
