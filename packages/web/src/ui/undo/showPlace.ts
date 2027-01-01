import type { ChangedPlace } from "@/web/notes/ChangedPlace";

import { DomText } from "../editable/domText";

/** On the element of a text block, with the ID of its text chunk. */
export const chunkAttribute = "data-chunk";

/** On the element of an embed, with the ID of its block. */
export const blockAttribute = "data-block";

const textLength = (element: HTMLElement) => Array.from(DomText.readText(element)).length;

/**
 * Moves the focus, and the caret in a text, to `place` in `root`, in view. Without one the focus stays, and goes to
 * `root` if what had it is gone, so that the keys still reach the body.
 */
export const showPlace = (root: HTMLElement, place: ChangedPlace | undefined): void => {
  const block = place && root.querySelector<HTMLElement>(place.kind === "text"
    ? `[${chunkAttribute}="${place.chunk}"]`
    : `[${blockAttribute}="${place.block}"]`);
  const element = place?.kind === "text" ? block?.querySelector<HTMLElement>("[contenteditable]") : block;
  if (!place || !element) {
    if (document.activeElement === document.body) root.focus({ preventScroll: true });
    return;
  }
  element.focus({ preventScroll: true });
  if (place.kind === "block") {
    element.scrollIntoView({ block: "nearest" });
    return;
  }
  const offset = place.offset ?? textLength(element);
  DomText.select(element, { anchor: offset, focus: offset });
  // An empty text that is only read takes no focus.
  if (document.activeElement === document.body) root.focus({ preventScroll: true });
  const { node } = DomText.pointAt(element, offset);
  (node instanceof HTMLElement ? node : node.parentElement)?.scrollIntoView({ block: "nearest" });
};
