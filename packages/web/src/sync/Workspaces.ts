import { WorkspaceId } from "@/core/domain/id";

const key = (user: string) => `memo.workspace:${user}`;

/** The workspace that `user` used last in this browser, if any. */
const last = (user: string): WorkspaceId | undefined => {
  try {
    const kept = localStorage.getItem(key(user));
    return kept === null ? undefined : WorkspaceId.from(kept);
  } catch {
    return undefined;
  }
};

const keep = (user: string, workspace: WorkspaceId): void => {
  try {
    localStorage.setItem(key(user), workspace);
  } catch {
    // The page then opens the first workspace next time.
  }
};

/**
 * The workspace to show of `listed`, those of the user: the one `chosen` on the page, else `last`, the one used last in
 * this browser, else the first. One not listed is passed over, as the user may no longer read it.
 */
const pick = (listed: readonly WorkspaceId[], chosen: WorkspaceId | undefined, last: WorkspaceId | undefined): WorkspaceId | undefined =>
  [chosen, last].find((each) => each !== undefined && listed.includes(each)) ?? listed[0];

/** */
export const Workspaces = { last, keep, pick };
