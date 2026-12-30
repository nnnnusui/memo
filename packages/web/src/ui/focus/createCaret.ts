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
