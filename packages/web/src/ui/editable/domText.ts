/**
 * The text of an editable element as the user sees it, and positions in it as code point offsets.
 *
 * To show an empty last line the browser keeps one line break more at the end than the text has, a `\n` or a `<br>`, so
 * one trailing line break is left out of the text; text rendered into the element has to add one when it ends with a
 * line break.
 */

/** An element with this, and what it holds, is not part of the text. */
export const statusOnlyAttribute = "data-status-only";

const skipStatusOnly = (node: Node): number =>
  node instanceof Element && node.hasAttribute(statusOnlyAttribute) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;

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
 * @example
 *   // <div contenteditable>ab<span>c\nd</span>ef\n\n</div>
 *   readText(element); // "abc\ndef\n"
 */
const readText = (element: HTMLElement): string => {
  const text = unitsOf(element).map(textOfUnit).join("");
  return text.endsWith("\n") ? text.slice(0, -1) : text;
};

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

/** Clamped to the end of the text. */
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

/** In code points. */
export type TextSelectionOffsets = { anchor: number; focus: number };

/** `undefined` unless both ends of the selection are inside `element`. */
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

const select = (element: HTMLElement, { anchor, focus }: TextSelectionOffsets) => {
  const from = pointAt(element, anchor);
  const to = pointAt(element, focus);
  document.getSelection()?.setBaseAndExtent(from.node, from.offset, to.node, to.offset);
};

export const DomText = { readText, offsetOf, pointAt, selectionOf, select };
