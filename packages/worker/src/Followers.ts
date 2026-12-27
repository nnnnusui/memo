import type { AssignmentState } from "@/core/authz/Assignment";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import { targetOf } from "./Env";

/**
 * The IDs that follow the ID of a Durable Object, and the one it follows itself. A follower that names another access
 * is kept too, as its assignment refuses to replace an access it does not name.
 */
export const createFollowers = (storage: DurableObjectStorage) => {
  storage.sql.exec("CREATE TABLE IF NOT EXISTS followers (id TEXT PRIMARY KEY)");
  const followedKey = "followed";

  return {
    all: (): string[] => storage.sql.exec<{ id: string }>("SELECT id FROM followers ORDER BY rowid").toArray().map((row) => row.id),
    set: (id: string, follows: boolean): void => {
      if (follows) storage.sql.exec("INSERT OR IGNORE INTO followers (id) VALUES (?)", id);
      else storage.sql.exec("DELETE FROM followers WHERE id = ?", id);
    },
    /** Tells the ID that `event` makes this one follow, and the one it followed before. */
    follow: async (event: StoredEvent, tell: (followed: string, follows: boolean) => Promise<void>): Promise<void> => {
      if (targetOf(event.stream).kind !== "assignment") return;
      if (event.kind !== "assigned" && event.kind !== "followed") return;
      const { follows } = event.payload as Pick<AssignmentState, "follows">;
      const before = storage.kv.get<string>(followedKey);
      if (follows === undefined || follows === before) return;
      if (before !== undefined) await tell(before, false);
      await tell(follows, true);
      storage.kv.put(followedKey, follows as string);
    },
  };
};
