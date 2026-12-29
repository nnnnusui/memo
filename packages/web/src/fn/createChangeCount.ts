import { createSignal, onSettled } from "solid-js";

/**
 * For a memo that recomputes from a source outside Solid. Subscribes once the component has settled.
 * @example
 *   const changeCount = createChangeCount(session.subscribe);
 *   const pending = createMemo(() => (changeCount(), session.pendingCount()));
 */
export const createChangeCount = (subscribe: (listener: () => void) => () => void) => {
  const [changeCount, setChangeCount] = createSignal(0);
  onSettled(() => subscribe(() => setChangeCount((n) => n + 1)));
  return changeCount;
};
