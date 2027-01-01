import { DomText, type TextSelectionOffsets } from "../editable/domText";

/** Of a text, kept while something else is shown in its place. */
export const createKeptCaret = () => {
  let kept: { element: HTMLElement; selection: TextSelectionOffsets } | undefined;
  return {
    keep: () => {
      const element = document.activeElement;
      const selection = element instanceof HTMLElement && element.isContentEditable ? DomText.selectionOf(element) : undefined;
      kept = selection && { element: element as HTMLElement, selection };
    },
    /** Returns whether there is a text to go back to. */
    restore: (): boolean => {
      if (!kept?.element.isConnected) return false;
      kept.element.focus({ preventScroll: true });
      DomText.select(kept.element, kept.selection);
      return true;
    },
  };
};
