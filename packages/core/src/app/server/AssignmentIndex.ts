import type { AssignmentState } from "@/core/authz/Assignment";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

const prefix = "assignment:";

/**
 * Which access each ID names, and which IDs follow each, as far as the events it is given tell, so it starts with an
 * empty store.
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
    accessOf: (id: string): string | undefined => named.get(id),
    /** The IDs that follow `id` and name `access`. */
    followersOf: (id: string, access: string): readonly string[] =>
      [...followers.get(id) ?? []].filter((follower) => named.get(follower) === access),
  };
};
