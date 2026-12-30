import { longestRise, spacesFor } from "@/web/fn/level";

/** On a block or the start of a line. The two of the same key, one in each column, are to be level. */
const levelKeyAttribute = "data-level-key";

const blockPrefix = "block:";

export const blockLevelKey = (block: string): string => blockPrefix + block;

/**
 * Of what may start a line. The space is no element, as the caret and the reading of an edited text would meet one, but
 * a box in the line that has it grow upwards. A block there would have an edited text show the line break before it as an
 * empty line.
 */
export const levelClass = [
  "data-[leveled]:before:inline-block data-[leveled]:before:h-[calc(1lh+var(--level))]",
  "data-[leveled]:before:align-bottom data-[leveled]:before:content-['']",
].join(" ");

type Part = { key: string; element: HTMLElement };

const partsOf = (column: HTMLElement): Part[] =>
  [...column.querySelectorAll<HTMLElement>(`[${levelKeyAttribute}]`)]
    .map((element) => ({ element, key: element.getAttribute(levelKeyAttribute) ?? "" }));

const isBlock = ({ key }: Part) => key.startsWith(blockPrefix);

/** That of the first character of a line, below the space above it. */
const topOf = (part: Part): number => {
  const text = isBlock(part) ? null : document.createTreeWalker(part.element, NodeFilter.SHOW_TEXT).nextNode();
  if (!text) return part.element.getBoundingClientRect().top;
  const range = document.createRange();
  range.setStart(text, 0);
  range.setEnd(text, 1);
  return range.getBoundingClientRect().top;
};

/** Less than this is not seen, and would keep the columns from settling. */
const tolerance = 0.5;

/** The space can move what is below it by less, as in a text shorter than its box, so it is found in a few rounds. */
const rounds = 5;

/**
 * Has what is the same in two columns level, by space above whichever is higher, for as long as what they hold or their
 * width changes. What is out of order in either column is left out. Returns the release.
 */
export const levelColumns = (left: HTMLElement, right: HTMLElement): (() => void) => {
  /** By an element, so that one drawn anew has none. */
  const spaces = new WeakMap<HTMLElement, number>();
  const spaceOf = ({ element }: Part) => spaces.get(element) ?? 0;

  const setSpace = (part: Part, space: number): boolean => {
    if (Math.abs(spaceOf(part) - space) < tolerance) return false;
    const { element } = part;
    spaces.set(element, space);
    if (isBlock(part)) element.style.marginTop = space === 0 ? "" : `${space}px`;
    else {
      element.style.setProperty("--level", `${space}px`);
      element.toggleAttribute("data-leveled", space !== 0);
    }
    return true;
  };

  /** From the top of the column and without the spaces, all of which are above what comes later in it. */
  const topsOf = (column: HTMLElement, parts: readonly Part[]): number[] => {
    let added = column.getBoundingClientRect().top;
    return parts.map((part) => {
      added += spaceOf(part);
      return topOf(part) - added;
    });
  };

  const level = () => {
    const [ones, others] = [partsOf(left), partsOf(right)];
    const places = new Map(others.map(({ key }, index) => [key, index]));
    const shared = ones.flatMap(({ key }, index) => {
      const place = places.get(key);
      return place === undefined ? [] : [{ left: index, right: place }];
    });
    const pairs = longestRise(shared.map((pair) => pair.right)).map((position) => shared[position]!);
    for (let round = 0; round < rounds; round++) {
      const [leftTops, rightTops] = [topsOf(left, ones), topsOf(right, others)];
      const found = spacesFor(pairs.map((pair) => ({ left: leftTops[pair.left]!, right: rightTops[pair.right]! })));
      const [leftSpaces, rightSpaces] = [new Map<number, number>(), new Map<number, number>()];
      pairs.forEach((pair, index) => {
        leftSpaces.set(pair.left, found[index]!.left);
        rightSpaces.set(pair.right, found[index]!.right);
      });
      const changed = [
        ...ones.map((part, index) => setSpace(part, leftSpaces.get(index) ?? 0)),
        ...others.map((part, index) => setSpace(part, rightSpaces.get(index) ?? 0)),
      ];
      if (!changed.includes(true)) return;
    }
  };

  // What changes in a column is level again before it is painted.
  let frame = 0;
  const schedule = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(level);
  };
  const resized = new ResizeObserver(schedule);
  const changed = new MutationObserver(schedule);
  for (const column of [left, right]) {
    resized.observe(column);
    changed.observe(column, { subtree: true, childList: true, characterData: true, attributeFilter: [levelKeyAttribute] });
  }
  return () => {
    cancelAnimationFrame(frame);
    resized.disconnect();
    changed.disconnect();
  };
};
