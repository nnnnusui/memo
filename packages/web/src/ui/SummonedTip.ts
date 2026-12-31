import { createContext, type Accessor } from "solid-js";

/** The marked text whose tooltip the keyboard has open, among those of one text. `dismiss` closes it. */
export type SummonedTip = { element: Accessor<HTMLElement | undefined>; dismiss: () => void };

export const SummonedTipContext = createContext<SummonedTip | null>(null);

/** On an element that has a tooltip, whose name it holds. */
export const tipAttribute = "data-tip";

/** What the tooltip is of, the same on each part that a text is drawn in. */
export const tipOfAttribute = "data-tip-of";
