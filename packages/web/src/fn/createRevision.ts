import { createSignal, onSettled } from "solid-js";

/**
 * A counter that grows each time `subscribe` reports a change, so that memos reading it recompute from a source
 * outside Solid. Subscribes once the component has settled and stops when it is disposed.
 * @example
 *   const revision = createRevision(workspace.subscribe);
 *   const pending = createMemo(() => (revision(), workspace.pendingCount()));
 */
export const createRevision = (subscribe: (listener: () => void) => () => void) => {
  const [revision, setRevision] = createSignal(0);
  onSettled(() => subscribe(() => setRevision((n) => n + 1)));
  return revision;
};
