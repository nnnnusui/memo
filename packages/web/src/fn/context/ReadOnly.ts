import { createContext, useContext } from "solid-js";

/**
 * Whether what is under it shows its state without changing it, such as a pane being read. Provided as
 * `<ReadOnly value={() => ...}>`; a nested one replaces the outer one, so that a part can be edited on its own while
 * the rest is read, as `<EditScope>` is, and reads `useReadOnly()` itself to stay read-only where the outer one is.
 */
export const ReadOnly = createContext<() => boolean>(() => false);

/**
 * Whether the nearest `ReadOnly` makes its content read-only; never when there is none. The means of editing are not
 * drawn meanwhile, and the buttons that change state and stay drawn are disabled, as `<ButtonMutation/>` is.
 */
export const useReadOnly = () => useContext(ReadOnly);
