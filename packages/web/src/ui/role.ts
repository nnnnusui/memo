import { createMemo, type Accessor } from "solid-js";

import { Role } from "@/core/authz/Role";
import { createRevision } from "@/web/fn/createRevision";
import { Grants } from "@/web/notes/Grants";
import type { ClientSession } from "@/web/sync/ClientSession";

import { useAggregates } from "./subscription";

/**
 * `ids` gives the ID, then the ones it would follow, nearest first, which stand in for it while its own assignment is
 * not known, as when the client has just created it and the server has not assigned it yet.
 */
export const useRole = (session: () => ClientSession, ids: () => readonly string[]): Accessor<Role | undefined> => {
  const revision = createRevision((listener) => session().subscribe(listener));
  useAggregates(() => (revision(), ids().flatMap((id) => Grants.targetsOf(session(), id))));
  return createMemo(() => {
    revision();
    const known = ids().find((id) => Grants.on(session(), id) !== undefined);
    return known === undefined ? undefined : Grants.roleOf(session(), known, session().name);
  });
};

export const mayWrite = (role: Role | undefined): boolean => Role.includes(role, "commenter");
