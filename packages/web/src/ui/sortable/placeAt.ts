/** `within` is the item that holds the list, `undefined` for an outermost one, which is at level 0. */
export type SortableList<Of> = { readonly of: Of; readonly level: number; readonly within: SortableItem<Of> | undefined };

export type SortableItem<Of> = { readonly id: string; readonly list: SortableList<Of> };

/** `after` is `null` for the start. */
export type SortablePlace<Of> = { list: SortableList<Of>; after: string | null };

/** The item itself, and those around it. */
const pathOf = <Of>(item: SortableItem<Of> | undefined): SortableItem<Of>[] => (item ? [item, ...pathOf(item.list.within)] : []);

export const isSamePlace = <Of>(a: SortablePlace<Of> | undefined, b: SortablePlace<Of> | undefined): boolean =>
  a?.list === b?.list && a?.after === b?.after;

/** Whether `item` stays where it is at `place`. `items` are in the order of the page. */
export const isOwnPlace = <Of>(items: readonly SortableItem<Of>[], item: SortableItem<Of>, place: SortablePlace<Of>): boolean => {
  if (place.list !== item.list) return false;
  const siblings = items.filter(({ list }) => list === item.list);
  return place.after === item.id || place.after === (siblings[siblings.indexOf(item) - 1]?.id ?? null);
};

/**
 * Where there is no item between `before` and `after`, which hold none: at the ends of the lists that end there, the
 * innermost first, in the list that goes on, and at the starts of those that start there. `goesOn` is the index of the
 * one in the list that goes on.
 */
const placesBetween = <Of>(before: SortableItem<Of> | undefined, after: SortableItem<Of> | undefined) => {
  const [left, right] = [pathOf(before), pathOf(after)];
  const common = before && after
    ? left.find(({ list }) => right.some((each) => each.list === list))?.list
    : (left.at(-1) ?? right.at(-1))?.list;
  const ends = left.slice(0, common && left.findIndex(({ list }) => list === common) + 1)
    .map(({ id, list }): SortablePlace<Of> => ({ list, after: id }));
  const inner = common ? right.slice(0, right.findIndex(({ list }) => list === common)) : right;
  const starts = (before || !common ? inner : [...inner, { list: common }])
    .map(({ list }): SortablePlace<Of> => ({ list, after: null })).reverse();
  return { places: [...ends, ...starts], goesOn: Math.max(0, ends.length - 1) };
};

/**
 * The place for `dragged` at the height `y`: the nearer edge of an item without items in it tells between which two it
 * is, and, where lists end or start there, in which. `level` asks for a list of that level, or else the nearest to it.
 * A place that `allows` refuses gives way to the nearest other one there. `current` stays between two items. May be
 * the place that `dragged` has.
 * @param p.items in the order of the page.
 */
export const placeAt = <Of>(p: {
  items: readonly SortableItem<Of>[];
  boxOf: (item: SortableItem<Of>) => { top: number; bottom: number };
  dragged: SortableItem<Of>;
  y: number;
  level?: number | undefined;
  current?: SortablePlace<Of> | undefined;
  allows: (place: SortablePlace<Of>) => boolean;
}): SortablePlace<Of> | undefined => {
  const outside = p.items.filter((item) => item === p.dragged || !pathOf(item).includes(p.dragged));
  const holding = new Set(outside.map(({ list }) => list.within));
  const leaves = outside.filter((item) => !holding.has(item)).map((item) => {
    const { top, bottom } = p.boxOf(item);
    return { item, top, bottom };
  });
  const count = leaves.filter(({ top, bottom }) => (top + bottom) / 2 < p.y).length;
  const [before, after] = [leaves[count - 1], leaves[count]];
  const { places, goesOn } = placesBetween(before?.item, after?.item);
  const wanted = () => {
    if (before && p.y <= before.bottom) return 0;
    if (after && p.y >= after.top) return places.length - 1;
    const current = places.findIndex((place) => isSamePlace(place, p.current));
    return current === -1 ? goesOn : current;
  };
  const index = wanted();
  const apart = (place: SortablePlace<Of>) => (p.level === undefined ? 0 : Math.abs(place.list.level - p.level));
  return places
    .map((place, at) => ({ place, apart: apart(place), steps: Math.abs(at - index) }))
    .filter(({ place }) => isOwnPlace(p.items, p.dragged, place) || p.allows(place))
    .sort((a, b) => a.apart - b.apart || a.steps - b.steps)[0]?.place;
};
