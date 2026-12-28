import { createContext, untrack, useContext, type ParentProps } from "solid-js";

import { createLayoutPersistence, type LayoutPersistenceApi } from "./createLayoutPersistence";

export type { LayoutPersistenceApi } from "./createLayoutPersistence";

/** `null` rather than `undefined`, which Solid takes for no default and throws for. */
export const LayoutPersistenceContext = createContext<LayoutPersistenceApi | null>(null);

/** In localStorage, each value under `${storageKey}:${id}`. `storageKey` is read once. */
export const LayoutPersistence = (p: ParentProps<{ storageKey?: string }>) => (
  <LayoutPersistenceContext value={createLayoutPersistence(() => localStorage, untrack(() => p.storageKey) ?? "layout")}>
    {p.children}
  </LayoutPersistenceContext>
);

/**
 * A component's own value is under its full ID (see `useId`), and others under `${id}:${suffix}`. `undefined` without
 * an ID or a `<LayoutPersistence>`.
 */
export const usePersistence = (id: string | undefined) => {
  const persistence = useContext(LayoutPersistenceContext);
  if (id === undefined || !persistence) return undefined;
  const keyOf = (suffix?: string) => (suffix === undefined ? id : `${id}:${suffix}`);
  return {
    load: (suffix?: string) => persistence.load(keyOf(suffix)),
    save: (value: unknown, suffix?: string) => persistence.save(keyOf(suffix), value),
  };
};

export type Persistence = NonNullable<ReturnType<typeof usePersistence>>;
