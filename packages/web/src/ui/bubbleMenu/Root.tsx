import { createContext, createSignal, onSettled, useContext, type ParentProps } from "solid-js";

/**
 * Text selected in a target: the DOM range, its text, the target, and the code point offsets of the selection in the
 * target's text, `start` inclusive and `end` exclusive.
 */
export type BubbleSelection = { range: Range; text: string; target: HTMLElement; start: number; end: number };

type BubbleMenuContextValue = {
  /** The selection the menu is open for; `undefined` while it is closed. */
  readonly selection: BubbleSelection | undefined;
  /** Closes the menu and clears the selection it was open for. */
  close: () => void;
  /** Makes `element` a target while it is drawn; returns the release. */
  register: (element: HTMLElement) => () => void;
};

const BubbleMenuContext = createContext<BubbleMenuContextValue>();

/** The selection and `close` of the nearest BubbleMenu, e.g. for a part inside its content; throws outside it. */
export const useBubbleMenu = () => {
  const context = useContext(BubbleMenuContext);
  if (!context) throw new Error("<BubbleMenu /> is not available");
  return context;
};

/** The code point offset in the text of `root` of a boundary point of a range. */
const offsetIn = (root: HTMLElement, container: Node, offset: number): number => {
  const before = document.createRange();
  before.setStart(root, 0);
  before.setEnd(container, offset);
  return Array.from(before.toString()).length;
};

/** The selection of the document, when it is a non-empty range that starts and ends in the same one of `targets`. */
const selectionIn = (targets: Iterable<HTMLElement>): BubbleSelection | undefined => {
  const selection = document.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return undefined;
  const range = selection.getRangeAt(0);
  for (const target of targets) {
    if (!target.contains(range.startContainer) || !target.contains(range.endContainer)) continue;
    const start = offsetIn(target, range.startContainer, range.startOffset);
    const end = offsetIn(target, range.endContainer, range.endOffset);
    return start < end ? { range, text: range.toString(), target, start, end } : undefined;
  }
  return undefined;
};

const same = (a: BubbleSelection | undefined, b: BubbleSelection) =>
  a !== undefined && a.target === b.target && a.start === b.start && a.end === b.end;

/**
 * Holds the selection the menu is open for, and renders no element of its own. The menu opens on a selection in one
 * of its targets once no pointer is pressed, so not while a selection is dragged but as soon as one is made with the
 * keyboard or by a script, and closes as soon as the selection is cleared or leaves the targets.
 */
export const Root = (p: ParentProps) => {
  const targets = new Set<HTMLElement>();
  // Written from the document's events and from parts of the content.
  const [selection, setSelection] = createSignal<BubbleSelection | undefined>(undefined, { ownedWrite: true });

  const update = () => {
    const found = selectionIn(targets);
    if (!found) return setSelection(undefined);
    // Kept as it is when unchanged, such as on releasing an item of the menu, so that the item is not rendered anew
    // before its click.
    if (!same(selection(), found)) setSelection(found);
  };

  onSettled(() => {
    let pressed = false;
    const onPointerDown = () => {
      pressed = true;
    };
    const onPointerUp = () => {
      pressed = false;
      update();
    };
    const onSelectionChange = () => {
      if (!pressed) update();
      else if (selection() && !selectionIn(targets)) setSelection(undefined);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("pointerup", onPointerUp, true);
    document.addEventListener("selectionchange", onSelectionChange);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("pointerup", onPointerUp, true);
      document.removeEventListener("selectionchange", onSelectionChange);
    };
  });

  return (
    <BubbleMenuContext
      value={{
        get selection() { return selection(); },
        close: () => {
          setSelection(undefined);
          document.getSelection()?.removeAllRanges();
        },
        register: (element) => {
          targets.add(element);
          return () => {
            targets.delete(element);
            if (selection()?.target === element) setSelection(undefined);
          };
        },
      }}
    >
      {p.children}
    </BubbleMenuContext>
  );
};
