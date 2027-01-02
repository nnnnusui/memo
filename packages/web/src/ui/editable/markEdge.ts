import { tipOfAttribute } from "@/web/ui/SummonedTip";

import { DomText, statusOnlyAttribute } from "./domText";

const placeholderAttribute = "data-mark-edge";

const markAt = (element: HTMLElement, offset: number): HTMLElement | undefined => {
  const { node } = DomText.pointAt(element, offset);
  const mark = (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>(`[${tipOfAttribute}]`);
  return mark && element.contains(mark) ? mark : undefined;
};

const idsOf = (mark: HTMLElement | undefined): string[] => mark?.getAttribute(tipOfAttribute)?.split(" ") ?? [];

/** Those that insert at the selection, which a drop or a correction of the spelling does not. */
const atSelection = new Set(["insertText", "insertLineBreak", "insertParagraph", "insertFromPaste"]);

/**
 * Has what is inserted next at the caret, when that is at an edge of an annotation, go beside its element: the browser
 * puts it into the element otherwise. An empty text node would not hold the caret, while an image does.
 */
const stepOut = (element: HTMLElement) => {
  const selection = document.getSelection();
  if (!selection || !DomText.selectionOf(element)) return;
  if (!selection.isCollapsed) selection.deleteFromDocument();
  const caret = DomText.selectionOf(element)?.focus;
  if (caret === undefined) return;
  const text = Array.from(DomText.readText(element));
  // The point at an offset is at the end of what is before it.
  const before = caret > 0 ? markAt(element, caret) : undefined;
  const after = caret < text.length ? markAt(element, caret + 1) : undefined;
  if (idsOf(before).some((id) => idsOf(after).includes(id))) return;
  const startsLine = caret === 0 || text[caret - 1] === "\n";
  const mark = before ?? (startsLine ? after : undefined);
  if (!mark) return;
  const placeholder = document.createElement("img");
  placeholder.alt = "";
  placeholder.className = "inline w-0 h-0";
  placeholder.setAttribute(placeholderAttribute, "");
  placeholder.setAttribute(statusOnlyAttribute, "");
  const beside = document.createRange();
  if (before) {
    mark.after(placeholder);
    beside.setStartAfter(placeholder);
  } else {
    mark.before(placeholder);
    beside.setStartBefore(placeholder);
  }
  selection.collapse(beside.startContainer, beside.startOffset);
};

/** Once the text was inserted, as Backspace would remove the image in place of a character. */
const settle = (element: HTMLElement) => {
  for (const placeholder of element.querySelectorAll(`[${placeholderAttribute}]`)) placeholder.remove();
};

export const MarkEdge = { atSelection, stepOut, settle };
