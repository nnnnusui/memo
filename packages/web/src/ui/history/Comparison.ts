import { createContext, createSignal, useContext } from "solid-js";

import type { DocumentId } from "@/core/domain/id";
import type { PastBody } from "@/core/domain/readModel/PastBody";

/** The present and a past body side by side. */
export type Comparison = {
  /** Whether what differs between the columns is marked. */
  marked: () => boolean;
  setMarked: (marked: boolean) => void;
  /** As the column of the past shows it. `undefined` for a body that it does not show, or not yet. */
  pastOf: (document: DocumentId) => PastBody | undefined;
  /** Told by the column of the past. Returns the release. */
  keep: (document: DocumentId, body: PastBody) => () => void;
};

export const createComparison = (): Comparison => {
  const [marked, setMarked] = createSignal(true);
  const [bodies, setBodies] = createSignal<ReadonlyMap<DocumentId, PastBody>>(new Map(), { ownedWrite: true });
  return {
    marked,
    setMarked: (next) => setMarked(next),
    pastOf: (document) => bodies().get(document),
    keep: (document, body) => {
      setBodies((all) => new Map(all).set(document, body));
      return () => setBodies((all) => (all.get(document) === body ? new Map([...all].filter(([id]) => id !== document)) : all));
    },
  };
};

/** `readOnly` is that of around the comparison, as the present in the column of the past is only read. */
export type ComparisonColumn = Comparison & { side: "past" | "present"; readOnly: () => boolean };

/** `null` where one body shows at a time. */
export const ComparisonContext = createContext<ComparisonColumn | null>(null);

export const useComparison = () => useContext(ComparisonContext);
