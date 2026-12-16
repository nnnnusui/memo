/**
 * The text of an editable element as the user sees it, and positions in it as code point offsets. Text nodes count as
 * their data and `<br>` as a line break, in document order. To show an empty last line the browser keeps one line
 * break more at the end than the text has, a `\n` or a `<br>`, so one trailing line break is left out of the text;
 * text rendered into the element must add one when it ends with a line break. What is shown only for a status is
 * skipped.
 */

/**
 * The attribute of an element shown in the text only for a status, such as a rejected edit: it and what it holds are
 * not part of the text.
 */
export const statusOnlyAttribute = "data-status-only";

/** Skips what is shown only for a status, with everything inside it. */
const skipStatusOnly = (node: Node): number =>
  node instanceof Element && node.hasAttribute(statusOnlyAttribute) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;

/** The nodes that make up the text of `element`, in document order. */
const unitsOf = (element: HTMLElement): (Text | HTMLBRElement)[] => {
  const units: (Text | HTMLBRElement)[] = [];
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, skipStatusOnly);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof Text || node instanceof HTMLBRElement) units.push(node);
  }
  return units;
};

const textOfUnit = (unit: Text | HTMLBRElement): string => (unit instanceof Text ? unit.data : "\n");

const codePoints = (text: string): number => Array.from(text).length;

const indexIn = (parent: Node, child: Node): number => Array.prototype.indexOf.call(parent.childNodes, child);

/**
 * The text of `element`, without the trailing line break the browser keeps to show an empty last line.
 * @example
 *   // <div contenteditable>ab<span>c\nd</span>ef\n\n</div>
 *   readText(element); // "abc\ndef\n"
 */
const readText = (element: HTMLElement): string => {
  const text = unitsOf(element).map(textOfUnit).join("");
  return text.endsWith("\n") ? text.slice(0, -1) : text;
};

/** The code point offset in the text of `element` of the DOM point (`container`, `offset`). */
const offsetOf = (element: HTMLElement, container: Node, offset: number): number => {
  const before = document.createRange();
  before.setStart(element, 0);
  before.setEnd(container, offset);
  let total = 0;
  for (const unit of unitsOf(element)) {
    if (unit === container) return total + codePoints((unit as Text).data.slice(0, offset));
    const parent = unit.parentNode;
    if (!parent) continue;
    // Counted once its end is still before the point, inside the range from the start of the element.
    const end = unit instanceof Text
      ? before.comparePoint(unit, unit.length)
      : before.comparePoint(parent, indexIn(parent, unit) + 1);
    if (end !== 0) break;
    total += codePoints(textOfUnit(unit));
  }
  return total;
};

/** The DOM point at code point offset `offset` of the text of `element`, clamped to its end. */
const pointAt = (element: HTMLElement, offset: number): { node: Node; offset: number } => {
  let total = 0;
  for (const unit of unitsOf(element)) {
    if (unit instanceof Text) {
      const chars = Array.from(unit.data);
      if (offset <= total + chars.length) return { node: unit, offset: chars.slice(0, offset - total).join("").length };
      total += chars.length;
    } else {
      const parent = unit.parentNode;
      if (parent && offset <= total) return { node: parent, offset: indexIn(parent, unit) };
      total += 1;
    }
  }
  return { node: element, offset: element.childNodes.length };
};

/** A selection in the text of an element, as code point offsets of its anchor and its focus. */
export type TextSelectionOffsets = { anchor: number; focus: number };

/** The selection of the document as offsets in the text of `element`, when both its ends are inside it. */
const selectionOf = (element: HTMLElement): TextSelectionOffsets | undefined => {
  const selection = document.getSelection();
  const { anchorNode, focusNode } = selection ?? {};
  if (!selection || !anchorNode || !focusNode) return undefined;
  if (!element.contains(anchorNode) || !element.contains(focusNode)) return undefined;
  return {
    anchor: offsetOf(element, anchorNode, selection.anchorOffset),
    focus: offsetOf(element, focusNode, selection.focusOffset),
  };
};

/** Selects the text of `element` from `anchor` to `focus`, as code point offsets. */
const select = (element: HTMLElement, { anchor, focus }: TextSelectionOffsets) => {
  const from = pointAt(element, anchor);
  const to = pointAt(element, focus);
  document.getSelection()?.setBaseAndExtent(from.node, from.offset, to.node, to.offset);
};

/** Reading the text of an editable element, and its selection as code point offsets. */
export const DomText = { readText, offsetOf, pointAt, selectionOf, select };
