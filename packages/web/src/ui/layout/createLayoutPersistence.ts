import { WebLog } from "@/web/logger";

const logger = WebLog.getLogger(["layout"]);

/**
 * Loads and saves the layout's values by key; what is missing, unreadable or unwritable reads as `undefined` and is
 * left to the session.
 */
export type LayoutPersistenceApi = {
  load: (key: string) => unknown;
  save: (key: string, value: unknown) => void;
};

/**
 * Persistence in a Web Storage, each value as JSON under `${storageKey}:${key}`; failures are logged, not thrown.
 */
export const createLayoutPersistence = (storage: () => Pick<Storage, "getItem" | "setItem">, storageKey: string): LayoutPersistenceApi => {
  const keyOf = (key: string) => `${storageKey}:${key}`;
  return {
    load: (key) => {
      try {
        const value = storage().getItem(keyOf(key));
        return value === null ? undefined : JSON.parse(value) as unknown;
      } catch (error) {
        logger.warn("Could not restore the layout {key}: {error}", { key: keyOf(key), error });
        return undefined;
      }
    },
    save: (key, value) => {
      try {
        storage().setItem(keyOf(key), JSON.stringify(value));
      } catch (error) {
        logger.warn("Could not save the layout {key}: {error}", { key: keyOf(key), error });
      }
    },
  };
};
