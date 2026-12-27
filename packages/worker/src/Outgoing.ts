import { retryDelay } from "./LaneRunner";

export type Outgoing<Message> = {
  /** Keeps `message` until it is sent, in place of the one kept under the same `key`. */
  put: (key: string, message: Message) => void;
  /** Sends every message kept, and leaves those that fail to a later alarm. Never throws. */
  flush: () => Promise<void>;
};

/** How many messages are sent at once. */
const atOnce = 20;

/**
 * Messages to other Durable Objects, kept in storage from the turn that makes them until `send` resolves, so each is
 * sent at least once, and the latest of a key last. They are independent, so one that fails holds back no other. It
 * uses the alarm of its Durable Object, whose handler calls `flush`.
 */
export const createOutgoing = <Message>(p: {
  storage: DurableObjectStorage;
  send: (message: Message) => Promise<void>;
}): Outgoing<Message> => {
  const { sql, kv } = p.storage;
  sql.exec("CREATE TABLE IF NOT EXISTS outgoing (seq INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL UNIQUE, json TEXT NOT NULL)");
  let running: Promise<void> | undefined;

  const run = async (): Promise<void> => {
    await Promise.resolve();
    const failed = new Set<number>();
    try {
      for (;;) {
        const rows = sql.exec<{ seq: number; json: string }>("SELECT seq, json FROM outgoing ORDER BY seq").toArray()
          .filter(({ seq }) => !failed.has(seq)).slice(0, atOnce);
        if (rows.length === 0) break;
        await Promise.all(rows.map(async ({ seq, json }) => {
          try {
            await p.send(JSON.parse(json) as Message);
            // A message put meanwhile under the same key has a number of its own, and stays.
            sql.exec("DELETE FROM outgoing WHERE seq = ?", seq);
          } catch (error) {
            console.warn("a message is left to be sent again", error);
            failed.add(seq);
          }
        }));
      }
      const failures = failed.size === 0 ? 0 : (kv.get<number>("outgoingFailures") ?? 0) + 1;
      if (failures !== (kv.get<number>("outgoingFailures") ?? 0)) kv.put("outgoingFailures", failures);
      if (failures > 0) void p.storage.setAlarm(Date.now() + retryDelay(failures));
    } finally {
      // In the same turn as the last look at the table, so no message put after it is left to a run that has ended.
      running = undefined;
    }
  };

  return {
    put: (key, message) => {
      sql.exec("INSERT OR REPLACE INTO outgoing (key, json) VALUES (?, ?)", key, JSON.stringify(message));
      // For when the instance ends before the flush that follows.
      void p.storage.setAlarm(Date.now() + retryDelay(1));
    },
    flush: () => (running ??= run()),
  };
};
