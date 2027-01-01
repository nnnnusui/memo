import { createContext, createMemo, createSignal, useContext } from "solid-js";

import type { ReferentId } from "@/core/domain/id";
import type { HistoryEntry } from "@/core/domain/readModel/History";

/** An entry of the history of `referent`. */
export type ChosenEntry = Pick<HistoryEntry, "began" | "ended"> & { referent: ReferentId };

/** The list of histories beside a body, which can hold those of the sections in it too. */
export type HistoryScope = {
  /** Whose histories are in the list, which is closed while there are none. */
  bodies: () => readonly ReferentId[];
  has: (referent: ReferentId) => boolean;
  /** Taking the outermost body out closes the list. */
  toggle: (referent: ReferentId) => void;
  close: () => void;
  /** The bodies in the list show as of this entry. `undefined` for the present. */
  chosen: () => ChosenEntry | undefined;
  choose: (entry: ChosenEntry | undefined) => void;
  /** Whether an entry shows beside the present rather than in its place. */
  comparing: () => boolean;
  setComparing: (comparing: boolean) => void;
  /** Whether what the entry changed, or what differs from the present beside it, is marked. */
  marked: () => boolean;
  setMarked: (marked: boolean) => void;
};

export const HistoryScopeContext = createContext<HistoryScope>();

export const useHistoryScope = (): HistoryScope => useContext(HistoryScopeContext);

type Shown = { root: ReferentId; bodies: readonly ReferentId[]; chosen?: ChosenEntry | undefined };

/** `root` is the outermost body, if there is one yet. A list that is open goes on to the next one. */
export const createHistoryScope = (root: () => ReferentId | undefined): HistoryScope => {
  const [stored, setStored] = createSignal<Shown>();
  const [comparing, setComparing] = createSignal(false);
  const [marked, setMarked] = createSignal(true);
  const shown = createMemo((): Shown | undefined => {
    const current = stored();
    const id = root();
    if (!current || id === undefined) return undefined;
    return current.root === id ? current : { root: id, bodies: [id] };
  });
  const bodies = createMemo(() => shown()?.bodies ?? []);
  const has = (referent: ReferentId) => bodies().includes(referent);
  const close = () => setStored(undefined);
  const show = (next: Omit<Shown, "root">) => {
    const id = root();
    if (id !== undefined) setStored({ root: id, ...next });
  };
  return {
    bodies, has, close,
    toggle: (referent) => {
      const rest = bodies().filter((id) => id !== referent);
      if (has(referent) && (referent === root() || rest.length === 0)) close();
      else show({ bodies: has(referent) ? rest : [...rest, referent], chosen: shown()?.chosen });
    },
    chosen: () => shown()?.chosen,
    choose: (chosen) => show({ bodies: bodies(), chosen }),
    comparing,
    setComparing: (next) => setComparing(next),
    marked,
    setMarked: (next) => setMarked(next),
  };
};
