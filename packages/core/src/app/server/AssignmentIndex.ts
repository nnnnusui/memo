import type { AssignmentState } from "@/core/authz/Assignment";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

const prefix = "assignment:";

/**
 * Which access each ID names, and which IDs follow each, from the events of the assignments, for what one assignment
 * cannot tell: whom a reassignment goes on to, and which streams a change of grants concerns. A decision never reads
 * it. It follows the events it is given, so it starts with an empty store.
 */
export const createAssignmentIndex = () => {
  const named = new Map<string, string>();
  const followed = new Map<string, string>();
  const followers = new Map<string, Set<string>>();

  const follow = (id: string, follows: string | undefined) => {
    const before = followed.get(id);
    if (before !== undefined) followers.get(before)?.delete(id);
    if (follows === undefined) return;
    followed.set(id, follows);
    const known = followers.get(follows) ?? new Set();
    followers.set(follows, known.add(id));
  };

  return {
    apply: (event: StoredEvent): void => {
      if (!event.stream.startsWith(prefix)) return;
      const id = event.stream.slice(prefix.length);
      const { access, follows } = event.payload as Partial<AssignmentState>;
      if (access !== undefined) named.set(id, access);
      if (event.kind === "assigned" || event.kind === "followed") follow(id, follows);
    },
    /** The access `id` names, or `undefined` when it has no assignment. */
    accessOf: (id: string): string | undefined => named.get(id),
    /** The IDs that follow `id` and name `access`. */
    followersOf: (id: string, access: string): readonly string[] =>
      [...followers.get(id) ?? []].filter((follower) => named.get(follower) === access),
  };
};
