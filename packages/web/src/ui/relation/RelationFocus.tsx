import { createContext, createSignal, useContext, type ParentProps } from "solid-js";

import type { ReferentId } from "@/core/domain/id";

export type RelationFocus = {
  referent: () => ReferentId | undefined;
  focus: (referent: ReferentId) => void;
  close: () => void;
};

const RelationFocusContext = createContext<RelationFocus>();

/** Outside a `RelationFocusProvider`, focusing does nothing. */
const none: RelationFocus = { referent: () => undefined, focus: () => {}, close: () => {} };

export const useRelationFocus = (): RelationFocus => useContext(RelationFocusContext) ?? none;

/** Shared by those who open the side panel, such as the annotate panel, and the side panel itself. */
export const RelationFocusProvider = (props: ParentProps) => {
  const [referent, setReferent] = createSignal<ReferentId>();
  const focus: RelationFocus = { referent, focus: (id) => setReferent(() => id), close: () => setReferent(undefined) };
  return <RelationFocusContext value={focus}>{props.children}</RelationFocusContext>;
};
