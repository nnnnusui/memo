import { createSignal, onSettled } from "solid-js";

/**
 * For a memo that recomputes from a source outside Solid. Subscribes once the component has settled.
 * @example
 *   const revision = createRevision(session.subscribe);
 *   const pending = createMemo(() => (revision(), session.pendingCount()));
 */
export const createRevision = (subscribe: (listener: () => void) => () => void) => {
  const [revision, setRevision] = createSignal(0);
  onSettled(() => subscribe(() => setRevision((n) => n + 1)));
  return revision;
};
