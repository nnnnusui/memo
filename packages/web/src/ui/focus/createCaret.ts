/** On the part of an element that stands for the caret where there is none, as in a text that is only read. */
export const inPlaceOfCaretAttribute = "data-in-place-of-caret";

type Point = { node: Node; offset: number };

const lengthOf = (node: Node): number => (node instanceof CharacterData ? node.length : node.childNodes.length);

/** The text may have become shorter since. */
const clamped = ({ node, offset }: Point): [Node, number] => [node, Math.min(offset, lengthOf(node))];

const selectionIn = (element: Element): { anchor: Point; focus: Point } | undefined => {
  const selection = document.getSelection();
  const { anchorNode, focusNode } = selection ?? {};
  if (!selection || !anchorNode || !focusNode || !element.contains(anchorNode) || !element.contains(focusNode)) return undefined;
  return { anchor: { node: anchorNode, offset: selection.anchorOffset }, focus: { node: focusNode, offset: selection.focusOffset } };
};

/**
 * The last selection in an element. The page has one selection for all, which focusing an input elsewhere takes away,
 * and an action may clear.
 */
export const createCaret = () => {
  let kept: ReturnType<typeof selectionIn>;
  return {
    /** Keeps the selection if it is in `element` now. */
    keepIn: (element: Element) => {
      kept = selectionIn(element) ?? kept;
    },
    /**
     * The top of where the caret is or was in `element`, in the window, or of the middle of what stands for it. The start
     * of its text without either.
     */
    placeIn: (element: Element): { x: number; y: number } => {
      const [stand] = element.querySelector(`[${inPlaceOfCaretAttribute}]`)?.getClientRects() ?? [];
      if (stand) return { x: stand.x + stand.width / 2, y: stand.y };
      const { focus } = selectionIn(element) ?? kept ?? {};
      if (focus && element.contains(focus.node)) {
        const range = document.createRange();
        range.setStart(...clamped(focus));
        const { x, y, height } = range.getBoundingClientRect();
        // The browser gives no box where the caret is beside no character.
        if (height > 0) return { x, y };
      }
      const { x, y } = element.getBoundingClientRect();
      const { paddingLeft, paddingTop } = getComputedStyle(element);
      return { x: x + parseFloat(paddingLeft), y: y + parseFloat(paddingTop) };
    },
    /**
     * To be taken before `element` is focused, which moves the caret to its start. `undefined` when the selection is
     * still there, or none was kept.
     */
    restorerIn: (element: Element) => {
      if (selectionIn(element) || !kept) return undefined;
      const { anchor, focus } = kept;
      if (!element.contains(anchor.node) || !element.contains(focus.node)) return undefined;
      return (collapsed: boolean) => {
        document.getSelection()?.setBaseAndExtent(...clamped(collapsed ? focus : anchor), ...clamped(focus));
      };
    },
  };
};

export type Caret = ReturnType<typeof createCaret>;
