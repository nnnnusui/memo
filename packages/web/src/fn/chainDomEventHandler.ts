/** Calls a DOM event callback, a function or an object with `handleEvent`, as Solid accepts both. */
const invokeEventCallback = <Args extends unknown[]>(callback: unknown, ...args: Args) => {
  if (typeof callback === "function") {
    (callback as (...args: Args) => void)(...args);
    return;
  }

  (callback as { handleEvent?: (...args: Args) => void } | undefined)?.handleEvent?.(...args);
};

/**
 * A handler that calls the callbacks of `callbackAccessors` in order, then `nextCallback`, stopping once one of them
 * prevents the event's default, so that a caller's handler can cancel a component's own.
 * @example
 *   const onClick = chainDomEventHandler(() => popover.toggle(), [() => props.onClick]);
 */
export const chainDomEventHandler = <Args extends unknown[]>(
  nextCallback: unknown,
  callbackAccessors: (() => unknown)[],
): ((...args: Args) => void) => {
  return (...args: Args) => {
    for (const callbackAccessor of callbackAccessors) {
      invokeEventCallback(callbackAccessor(), ...args);
      const event = args[0];
      if (event && typeof event === "object" && "defaultPrevented" in event && event.defaultPrevented) return;
    }
    invokeEventCallback(nextCallback, ...args);
  };
};
