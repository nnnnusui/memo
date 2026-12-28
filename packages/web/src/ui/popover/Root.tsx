import { createContext, createSignal, createUniqueId, ParentProps, useContext } from "solid-js";

type PopoverContextValue = {
  contentId: string;
  readonly opened: boolean;
  setOpened: (opened: boolean) => void;
  open: () => void;
  close: () => void;
  toggle: () => void;
  /** Unless `anchor` is set on Content. */
  readonly anchor: HTMLElement | undefined;
  setAnchor: (element: HTMLElement | undefined) => void;
};

const PopoverContext = createContext<PopoverContextValue>();

/** Throws outside a Popover. */
export const usePopoverContext = () => {
  const context = useContext(PopoverContext);
  if (!context) throw new Error("<Popover /> is not available");
  return context;
};

/**
 * Uncontrolled unless `open` is given. `onOpenChange` is told every change asked for, such as closing by Escape or a
 * press outside.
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
