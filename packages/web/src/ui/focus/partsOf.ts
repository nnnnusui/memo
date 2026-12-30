const focusable = [
  "button:not(:disabled)", "input:not(:disabled)", "select:not(:disabled)", "textarea:not(:disabled)", "a[href]", "[tabindex='0']",
].map((each) => `${each}:not([tabindex='-1'])`).join(", ");

/** The stops of Tab in a popover, which may be one itself, as a toolbar is. */
export const partsOf = (popover: HTMLElement): HTMLElement[] =>
  [...(popover.matches(focusable) ? [popover] : []), ...popover.querySelectorAll<HTMLElement>(focusable)];

/** Whether Ctrl+. leads into the popover, rather than past it. */
export const canEnter = (popover: HTMLElement): boolean => partsOf(popover).length > 0;
