import { createContext, createSignal, createUniqueId, ParentProps, useContext } from "solid-js";

type PopoverContextValue = {
  /** The ID of the Popover.Content's element, for the anchor's `aria-controls`. */
  contentId: string;
  readonly opened: boolean;
  setOpened: (opened: boolean) => void;
  open: () => void;
  close: () => void;
  toggle: () => void;
  /** The element the content is placed next to, unless `anchor` is set on Content. */
  readonly anchor: HTMLElement | undefined;
  setAnchor: (element: HTMLElement | undefined) => void;
};

const PopoverContext = createContext<PopoverContextValue>();

/** Accesses the nearest Popover; throws outside it. */
export const usePopoverContext = () => {
  const context = useContext(PopoverContext);
  if (!context) throw new Error("<Popover /> is not available");
  return context;
};

/**
 * Holds whether the popover is open, uncontrolled unless `open` is given; `onOpenChange` is told every change asked
 * for, such as closing by Escape or a press outside. Renders no element of its own.
 *
 */
export const Root = (p: ParentProps<{
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (opened: boolean) => void;
}>) => {
  const contentId = createUniqueId();
  // Written from effects of the content too, e.g. closing on Escape.
  const [uncontrolled, setUncontrolled] = createSignal(p.defaultOpen ?? false, { ownedWrite: true });
  const [anchor, setAnchor] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  const opened = () => p.open ?? uncontrolled();
  const setOpened = (next: boolean) => {
    if (next === opened()) return;
    setUncontrolled(next);
    p.onOpenChange?.(next);
  };

  return (
    <PopoverContext
      value={{
        contentId,
        get opened() { return opened(); },
        setOpened,
        open: () => setOpened(true),
        close: () => setOpened(false),
        toggle: () => setOpened(!opened()),
        get anchor() { return anchor(); },
        setAnchor: (element) => setAnchor(() => element),
      }}
    >
      {p.children}
    </PopoverContext>
  );
};
