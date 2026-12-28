import { createContext, createSignal, onSettled, useContext, type ParentProps } from "solid-js";

/** `start` and `end` are code point offsets in the text of `target`, `start` inclusive and `end` exclusive. */
export type BubbleSelection = { range: Range; text: string; target: HTMLElement; start: number; end: number };

type BubbleMenuContextValue = {
  /** `undefined` while the menu is closed. */
  readonly selection: BubbleSelection | undefined;
  /** Clears the selection that the menu was open for, too. */
  close: () => void;
  /** Returns the release. */
  register: (element: HTMLElement) => () => void;
};

const BubbleMenuContext = createContext<BubbleMenuContextValue>();

/** Throws outside a BubbleMenu. */
export const useBubbleMenu = () => {
  const context = useContext(BubbleMenuContext);
  if (!context) throw new Error("<BubbleMenu /> is not available");
  return context;
};

/** In code points. */
const offsetIn = (root: HTMLElement, container: Node, offset: number): number => {
  const before = document.createRange();
  before.setStart(root, 0);
  before.setEnd(container, offset);
  return Array.from(before.toString()).length;
};

/** `undefined` unless the selection is not empty, and starts and ends in the same target. */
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
 * The menu opens once no pointer is pressed, so not while a selection is dragged, but as soon as one is made with the
 * keyboard or by a script.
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
