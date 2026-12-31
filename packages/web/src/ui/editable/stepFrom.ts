/** Vertical, as `DOMRect` has it. */
type Extent = { top: number; bottom: number };

/**
 * The index to go to from `current`, by one. Without `current`, the first that is not above `view`, or going back the
 * last that is not below it. Stays at either end. `undefined` when there are none.
 * @example
 *   stepFrom(undefined, 1, [{ top: -50, bottom: -30 }, { top: 10, bottom: 30 }], { top: 0, bottom: 100 }); // 1
 */
export const stepFrom = (current: number | undefined, by: 1 | -1, items: readonly Extent[], view: Extent): number | undefined => {
  if (items.length === 0) return undefined;
  const last = items.length - 1;
  if (current !== undefined) return Math.min(Math.max(current + by, 0), last);
  const found = by > 0
    ? items.findIndex(({ bottom }) => bottom > view.top)
    : items.map(({ top }) => top < view.bottom).lastIndexOf(true);
  if (found !== -1) return found;
  return by > 0 ? last : 0;
};
