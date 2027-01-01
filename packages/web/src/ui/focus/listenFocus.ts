import { bindKeys } from "../keyGuide";
import type { Caret } from "./createCaret";
import type { FocusTree } from "./createFocusTree";
import { canEnter, partsOf } from "./partsOf";

/**
 * Tells `tree` of the focus of the page and `caret` of its selection, and moves the focus by keys:
 *
 * - Ctrl+. goes into what the region with the focus offers to open, else into the innermost open popover, and from inside
 *   one into the next outwards, then from the last back as Escape does. One with nothing to focus is passed over.
 * - Escape goes back to where the focus and the caret were before the popovers, and leaves the popover open. One that
 *   took the focus as it opened (`data-take-focus`) is closed by it instead.
 * - Tab from the last part of a popover, and Shift+Tab from the first, go back as Escape does.
 *
 * The focus goes back too once an action closes the popover, unless the action moves it. Returns the release.
 */
export const listenFocus = (tree: FocusTree, caret: Caret): (() => void) => {
  /** `collapsed` leaves a selection that was there as a caret at its end. */
  const goBack = ({ collapsed = false } = {}): boolean => {
    const origin = tree.origin();
    if (!origin?.isConnected) return false;
    const restore = caret.restorerIn(origin);
    origin.focus();
    if (document.activeElement !== origin) return false;
    restore?.(collapsed);
    return true;
  };

  const back = "元の位置に戻る";
  const canGoBack = () => tree.origin()?.isConnected === true;

  /** Whether Tab leaves the popover that has the focus. */
  const atEnd = (end: "first" | "last"): boolean => {
    const popover = tree.popover();
    return popover !== undefined && canGoBack() && document.activeElement === partsOf(popover).at(end === "first" ? 0 : -1);
  };

  const guideNext = (): string | undefined => {
    const offered = tree.offered()?.guide();
    if (offered !== undefined) return `${offered}へ`;
    const next = tree.nextPopover(canEnter);
    if (!next) return tree.popover() && canGoBack() ? back : undefined;
    return !tree.within(next.scope) ? `${next.element.getAttribute("aria-label") ?? "開いている表示"}へ` : undefined;
  };
  const enterNext = () => {
    const letGo = tree.offered()?.open();
    const next = tree.nextPopover(canEnter);
    if (next) partsOf(next.element)[0]?.focus();
    else if (tree.popover()) goBack();
    letGo?.();
  };

  const guideEscape = (): string | undefined => {
    const popover = tree.popover();
    return popover && !popover.hasAttribute("data-take-focus") && canGoBack() ? back : undefined;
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
      if (!popover.isConnected && document.activeElement === document.body) goBack({ collapsed: true });
    });
  };
  const onSelectionChange = () => {
    const origin = tree.origin();
    if (origin) caret.keepIn(origin);
  };
  // On the window, so that Escape is handled before an open popover hears it on the document and closes.
  const releaseKeys = bindKeys(window, [
    { trigger: "Ctrl+.", guide: guideNext, run: enterNext },
    { trigger: "Tab", guide: () => (atEnd("last") ? back : undefined), run: () => goBack() },
    { trigger: "Shift+Tab", guide: () => (atEnd("first") ? back : undefined), run: () => goBack() },
    { trigger: "Esc", guide: guideEscape, run: () => goBack() },
  ], { capture: true });
  const releaseTab = bindKeys(window, [
    { trigger: "Tab", guide: () => "次の項目へ" },
    { trigger: "Shift+Tab", guide: () => "前の項目へ" },
  ]);
  document.addEventListener("selectionchange", onSelectionChange);
  document.addEventListener("focusin", onFocusIn);
  document.addEventListener("focusout", onFocusOut);
  return () => {
    releaseKeys();
    releaseTab();
    document.removeEventListener("selectionchange", onSelectionChange);
    document.removeEventListener("focusin", onFocusIn);
    document.removeEventListener("focusout", onFocusOut);
  };
};
