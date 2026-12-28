import { AccessId, createAccess, type AccessState as AnyAccessState } from "@/shared/core/authz/Access";

import { DerivedId, WorkspaceId } from "@/core/domain/id";

import type { Role } from "./Role";

export { AccessId, type AccessError } from "@/shared/core/authz/Access";

export type AccessState = AnyAccessState<Role>;

export const Access = createAccess<Role>("owner");

/**
 * Its ID is derived from the workspace's. The workspace may be assigned another later: its assignment tells which one
 * decides it now.
 */
export const WorkspaceAccess = {
  of: (workspace: WorkspaceId): AccessId => AccessId.from(DerivedId.of(workspace)),
  workspaceOf: (access: string): WorkspaceId | undefined => {
    const workspace = DerivedId.sourceOf(access);
    return workspace === undefined ? undefined : WorkspaceId.from(workspace);
  },
  is: (access: string): boolean => DerivedId.sourceOf(access) !== undefined,
};
