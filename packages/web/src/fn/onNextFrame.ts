/** In milliseconds. A page in the background has no frames. */
const longest = 100;

/** Outside a browser, on a timer. Returns the means to cancel it. */
export const onNextFrame = (run: () => void): (() => void) => {
  const frame = typeof requestAnimationFrame === "function" ? requestAnimationFrame(() => done()) : undefined;
  const timer = setTimeout(() => done(), frame === undefined ? 0 : longest);
  const cancel = () => {
    clearTimeout(timer);
    if (frame !== undefined) cancelAnimationFrame(frame);
  };
  const done = () => {
    cancel();
    run();
  };
  return cancel;
};
