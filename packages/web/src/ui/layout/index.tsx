import { createContext, untrack, useContext, type ParentProps } from "solid-js";

import { createLayoutPersistence, type LayoutPersistenceApi } from "./createLayoutPersistence";

export type { LayoutPersistenceApi } from "./createLayoutPersistence";

/** `null` outside a provider, where nothing is persisted, as Solid takes `undefined` for no default and throws. */
export const LayoutPersistenceContext = createContext<LayoutPersistenceApi | null>(null);

/**
 * Persists the layout of the components under it that have an id, in localStorage, each value under
 * `${storageKey}:${id}` (`layout` by default). The storage key is read once.
 */
export const LayoutPersistence = (p: ParentProps<{ storageKey?: string }>) => (
  <LayoutPersistenceContext value={createLayoutPersistence(() => localStorage, untrack(() => p.storageKey) ?? "layout")}>
    {p.children}
  </LayoutPersistenceContext>
);

/**
 * The persistence of a component's full id (see `useId`), its own value under the id and others under
 * `${id}:${suffix}`; `undefined` without an id or a `<LayoutPersistence>`.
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
