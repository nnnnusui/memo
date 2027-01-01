import { tipAttribute, tipOfAttribute } from "@/web/ui/SummonedTip";

import { DomText } from "./domText";
import { stepFrom } from "./stepFrom";

/** In the order of the text. */
const partsOf = (text: HTMLElement): HTMLElement[] => [...text.querySelectorAll<HTMLElement>(`[${tipAttribute}]`)];

/** The first stays as it is drawn when what was typed in the others is accepted, which joins them to it. */
const firstOf = (parts: readonly HTMLElement[], part: HTMLElement): HTMLElement => {
  const of = part.getAttribute(tipOfAttribute);
  return (of === null ? undefined : parts.find((each) => each.getAttribute(tipOfAttribute) === of)) ?? part;
};

/** The parts of `text` that have a tooltip, in the order of the text, and one alone for what is drawn in several. */
export const tipsIn = (text: HTMLElement): HTMLElement[] => {
  const parts = partsOf(text);
  return parts.filter((part) => firstOf(parts, part) === part);
};

/**
 * Of `tipsIn`, what the caret is in, or else at the start or at the end of. `undefined` while characters are selected.
 */
export const tipAtCaret = (text: HTMLElement): HTMLElement | undefined => {
  const selection = document.getSelection();
  const { focusNode: node, focusOffset: offset } = selection ?? {};
  if (!selection?.isCollapsed || !node || offset === undefined || !text.contains(node)) return undefined;
  let before: HTMLElement | undefined;
  let after: HTMLElement | undefined;
  const parts = partsOf(text);
  for (const tip of parts) {
    const range = document.createRange();
    range.selectNodeContents(tip);
    const side = range.comparePoint(node, offset);
    if (side === 0) return firstOf(parts, tip);
    if (side < 0) {
      after = tip;
      break;
    }
    before = tip;
  }
  if (!before && !after) return undefined;
  const caret = DomText.offsetOf(text, node, offset);
  if (after && DomText.offsetOf(text, after, 0) === caret) return firstOf(parts, after);
  return before && DomText.offsetOf(text, before, before.childNodes.length) === caret ? firstOf(parts, before) : undefined;
};

/** What of the window shows `element`, past what scrolls or clips it. */
const viewOf = (element: HTMLElement): { top: number; bottom: number } => {
  let view = { top: 0, bottom: window.innerHeight };
  for (let each = element.parentElement; each; each = each.parentElement) {
    if (getComputedStyle(each).overflowY === "visible") continue;
    const { top, bottom } = each.getBoundingClientRect();
    view = { top: Math.max(view.top, top), bottom: Math.min(view.bottom, bottom) };
  }
  return view;
};

/** Of `tipsIn`, the next one from `current`, or one in view without it. */
export const tipToward = (text: HTMLElement, current: HTMLElement | undefined, by: 1 | -1): HTMLElement | undefined => {
  const tips = tipsIn(text);
  const at = current ? tips.indexOf(current) : -1;
  const next = stepFrom(at === -1 ? undefined : at, by, tips.map((tip) => tip.getBoundingClientRect()), viewOf(text));
  return next === undefined ? undefined : tips[next];
};
