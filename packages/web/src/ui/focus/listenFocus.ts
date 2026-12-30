import type { FocusTree } from "./createFocusTree";

const focusable = "button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex='0']";

const partsOf = (element: Element): HTMLElement[] => [...element.querySelectorAll<HTMLElement>(focusable)];

/** By how far an arrow key moves in a toolbar. */
const steps: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1 };

/**
 * Tells `tree` of the focus of the page, and moves the focus by keys:
 *
 * - Alt+F10 goes into the nearest open popover, and from inside one into the next. One with nothing to focus is passed
 *   over.
 * - Escape goes back to where the focus was before the popovers, and leaves the popover open. One that took the focus as
 *   it opened (`data-take-focus`) is closed by it instead.
 * - The arrow keys go along a toolbar in a popover.
 *
 * The focus goes back too once an action closes the popover, unless the action moves it. Returns the release.
 */
export const listenFocus = (tree: FocusTree): (() => void) => {
  const goBack = (): boolean => {
    const origin = tree.origin();
    if (!origin?.isConnected) return false;
    origin.focus();
    return document.activeElement === origin;
  };

  const enterNext = (): boolean => {
    const popovers = tree.popovers().filter((each) => partsOf(each).length > 0);
    const current = tree.popover();
    const next = popovers[(current ? popovers.indexOf(current) + 1 : 0) % popovers.length];
    if (next) partsOf(next)[0]?.focus();
    return next !== undefined;
  };

  const step = (by: number): boolean => {
    const active = document.activeElement;
    const toolbar = active?.closest("[role=toolbar]");
    if (!(active instanceof HTMLElement) || !toolbar || !tree.popover()) return false;
    const parts = partsOf(toolbar);
    parts[(parts.indexOf(active) + by + parts.length) % parts.length]?.focus();
    return true;
  };

  const handle = (event: KeyboardEvent): boolean => {
    if (event.isComposing) return false;
    if (event.altKey && event.key === "F10") return enterNext();
    if (event.key === "Escape") {
      const popover = tree.popover();
      return popover !== undefined && !popover.hasAttribute("data-take-focus") && goBack();
    }
    const by = steps[event.key];
    return by !== undefined && step(by);
  };

  // On the window, so that Escape is handled before an open popover hears it on the document and closes.
  const onKeyDown = (event: KeyboardEvent) => {
    if (!handle(event)) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const onFocusIn = (event: FocusEvent) => {
    if (event.target instanceof HTMLElement) tree.moveTo(event.target);
  };
  const onFocusOut = (event: FocusEvent) => {
    if (event.relatedTarget) return;
    const popover = tree.popover();
    tree.moveTo(null);
    if (!popover) return;
    // Whether the popover closes, or the action moves the focus, is known only later.
    requestAnimationFrame(() => {
      if (!popover.isConnected && document.activeElement === document.body) goBack();
    });
  };
  window.addEventListener("keydown", onKeyDown, true);
  document.addEventListener("focusin", onFocusIn);
  document.addEventListener("focusout", onFocusOut);
  return () => {
    window.removeEventListener("keydown", onKeyDown, true);
    document.removeEventListener("focusin", onFocusIn);
    document.removeEventListener("focusout", onFocusOut);
  };
};
