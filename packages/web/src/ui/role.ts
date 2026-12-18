import { createMemo, type Accessor } from "solid-js";

import { Role } from "@/core/authz/Role";
import { createRevision } from "@/web/fn/createRevision";
import { Grants } from "@/web/notes/Grants";
import type { ClientSession } from "@/web/sync/ClientSession";

/**
 * The role of the session's user through `scopes`, ordered from the top, as it changes: the strongest one granted on
 * any of them. The access of the scopes is read by whoever shows them.
 */
export const useRole = (session: () => ClientSession, scopes: () => readonly string[]): Accessor<Role | undefined> => {
  const revision = createRevision((listener) => session().subscribe(listener));
  return createMemo(() => (revision(), Grants.roleOf(session(), scopes(), session().name)));
};

/** Whether `role` may change anything, which a `viewer` and someone with no role may not: they only read. */
export const mayWrite = (role: Role | undefined): boolean => Role.includes(role, "commenter");
