import { AccessId, createAccess, type AccessState as AnyAccessState } from "@/shared/core/authz/Access";

import { DerivedId, WorkspaceId } from "@/core/domain/id";

import type { Role } from "./Role";

export { AccessId, type AccessError } from "@/shared/core/authz/Access";

/** The grants shared by the IDs whose assignments name the access: what a user calls a permission tag. */
export type AccessState = AnyAccessState<Role>;

/** */
export const Access = createAccess<Role>("owner");

/**
 * The access a workspace is created with, its ID derived from the workspace's. The workspace may be assigned another
 * later: its assignment tells which one decides it now.
 */
export const WorkspaceAccess = {
  of: (workspace: WorkspaceId): AccessId => AccessId.from(DerivedId.of(workspace)),
  /** The workspace that `access` was created with, or `undefined` for any other access. */
  workspaceOf: (access: string): WorkspaceId | undefined => {
    const workspace = DerivedId.sourceOf(access);
    return workspace === undefined ? undefined : WorkspaceId.from(workspace);
  },
  /** Whether `access` is an ID only the system creates an access of. */
  is: (access: string): boolean => DerivedId.sourceOf(access) !== undefined,
};
