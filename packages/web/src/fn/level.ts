/**
 * The positions of the most numbers that go up, so that what is paired out of order is left out.
 * @example
 *   longestRise([0, 3, 1, 2]); // [0, 2, 3]
 */
export const longestRise = (numbers: readonly number[]): number[] => {
  /** The position of the smallest number that ends a rise of each length, from 1. */
  const ends: number[] = [];
  const previous: (number | undefined)[] = [];
  numbers.forEach((number, position) => {
    let [low, high] = [0, ends.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (numbers[ends[middle]!]! < number) low = middle + 1;
      else high = middle;
    }
    previous.push(ends[low - 1]);
    ends[low] = position;
  });
  const rise: number[] = [];
  for (let position = ends.at(-1); position !== undefined; position = previous[position]) rise.unshift(position);
  return rise;
};

/** Of the same thing in two columns: where it is, or how much space goes above it. */
export type Pair = { left: number; right: number };

/**
 * The space above each of `tops` that has the two of every pair level. The tops are in their order down the columns, as
 * they are without any space.
 */
export const spacesFor = (tops: readonly Pair[]): Pair[] => {
  const added = { left: 0, right: 0 };
  return tops.map(({ left, right }) => {
    const lower = (left + added.left) - (right + added.right);
    const space = { left: Math.max(0, -lower), right: Math.max(0, lower) };
    added.left += space.left;
    added.right += space.right;
    return space;
  });
};
