import { createContext, createSignal, useContext, type ParentProps } from "solid-js";

import type { ReferentId } from "@/core/domain/id";

/** The referent whose relations the side panel of a pane shows, and the ways to change it. */
export type RelationFocus = {
  referent: () => ReferentId | undefined;
  focus: (referent: ReferentId) => void;
  close: () => void;
};

const RelationFocusContext = createContext<RelationFocus>();

/** Nothing to focus on, outside a `RelationFocusProvider`: focusing does nothing. */
const none: RelationFocus = { referent: () => undefined, focus: () => {}, close: () => {} };

/** The relation focus of the pane the calling component is in. */
export const useRelationFocus = (): RelationFocus => useContext(RelationFocusContext) ?? none;

/**
 * Gives the components below one relation focus, such as the annotate panel that opens the side panel on the subject of
 * the relation it states, and the side panel that shows it.
 */
export const RelationFocusProvider = (props: ParentProps) => {
  const [referent, setReferent] = createSignal<ReferentId>();
  const focus: RelationFocus = { referent, focus: (id) => setReferent(() => id), close: () => setReferent(undefined) };
  return <RelationFocusContext value={focus}>{props.children}</RelationFocusContext>;
};
