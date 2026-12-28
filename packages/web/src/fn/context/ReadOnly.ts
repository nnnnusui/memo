import { createContext, useContext } from "solid-js";

/** A nested provider replaces the outer one, so that a part can be edited on its own while the rest is read. */
export const ReadOnly = createContext<() => boolean>(() => false);

export const useReadOnly = () => useContext(ReadOnly);
