const steps = {
  horizontal: { ArrowLeft: -1, ArrowRight: 1 },
  vertical: { ArrowUp: -1, ArrowDown: 1 },
} as const satisfies Record<string, Readonly<Record<string, number>>>;

/**
 * Around the ends. `undefined` for a key that does not move along `orientation`, or without items.
 * @example
 *   nextItem(["a", "b"], "b", "ArrowRight", "horizontal"); // "a"
 */
export const nextItem = <T>(
  items: readonly T[],
  current: T | undefined,
  key: string,
  orientation: keyof typeof steps,
): T | undefined => {
  if (key === "Home") return items[0];
  if (key === "End") return items.at(-1);
  const step = (steps[orientation] as Readonly<Record<string, number>>)[key];
  if (step === undefined) return undefined;
  const index = current === undefined ? -1 : items.indexOf(current);
  if (index === -1) return step > 0 ? items[0] : items.at(-1);
  return items[(index + step + items.length) % items.length];
};
