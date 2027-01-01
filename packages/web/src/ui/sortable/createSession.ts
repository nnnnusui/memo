import { createSignal } from "solid-js";

import { bindKeys } from "@/web/ui/keyGuide";

import { scrollerOf, scrollToward } from "./autoScroll";
import { bindPress, type Point } from "./bindPress";
import { isOwnPlace, placeAt, type SortableItem, type SortablePlace } from "./placeAt";

export type SessionOptions<Of> = {
  /** Every place that is not its own when left out. */
  canPlace?: ((item: SortableItem<Of>, place: SortablePlace<Of>) => boolean) | undefined;
  onPlace: (item: SortableItem<Of>, place: SortablePlace<Of>) => void;
  /** The level of the list that the pointer asks for, where several end or start. `undefined` where it asks for none. */
  levelAt?: ((point: Point) => number | undefined) | undefined;
};

type Dragged<Of> = { item: SortableItem<Of>; point: Point; place: SortablePlace<Of> | undefined };

/** Of the items below one root, one of which is dragged at a time. */
export const createSession = <Of>(options: SessionOptions<Of>) => {
  const elements = new Map<SortableItem<Of>, HTMLElement>();
  /** In the order of the page. */
  let items: readonly SortableItem<Of>[] = [];
  let cancelDrag: (() => void) | undefined;
  let draggedNow: SortableItem<Of> | undefined;
  /** `place` is another than its own. */
  const [dragged, setDragged] = createSignal<Dragged<Of> | undefined>(undefined, { ownedWrite: true });

  const sorted = () => [...elements]
    .sort(([, a], [, b]) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
    .map(([item]) => item);

  const start = (item: SortableItem<Of>, element: HTMLElement, release: () => void) => {
    let point: Point | undefined;
    let changed = false;
    let place: SortablePlace<Of> | undefined;
    let frame = 0;
    items = sorted();
    draggedNow = item;
    const scroller = scrollerOf(element);

    const update = (at: Point) => {
      place = placeAt({
        items,
        boxOf: (each) => elements.get(each)?.getBoundingClientRect() ?? { top: 0, bottom: 0 },
        dragged: item,
        y: at.y,
        level: options.levelAt?.(at),
        current: place,
        allows: (to) => options.canPlace?.(item, to) ?? true,
      });
      setDragged(() => ({ item, point: at, place: place && !isOwnPlace(items, item, place) ? place : undefined }));
    };
    const onFrame = () => {
      if (point) {
        const scrolled = scroller !== undefined && scrollToward(scroller, point.y);
        if (changed || scrolled) update(point);
        changed = false;
      }
      frame = requestAnimationFrame(onFrame);
    };
    const end = () => {
      cancelAnimationFrame(frame);
      releaseKeys();
      window.removeEventListener("blur", cancel);
      cancelDrag = undefined;
      draggedNow = undefined;
      setDragged(undefined);
    };
    const cancel = () => {
      release();
      end();
    };
    const releaseKeys = bindKeys(document, [{ trigger: "Esc", guide: () => "並べ替えをやめる", run: cancel }], { capture: true });
    window.addEventListener("blur", cancel);
    cancelDrag = cancel;
    frame = requestAnimationFrame(onFrame);
    return {
      onMove: (to: Point) => {
        point = to;
        changed = true;
      },
      onDrop: (to: Point) => {
        update(to);
        const [dropped, own] = [place, place && isOwnPlace(items, item, place)];
        end();
        if (dropped && !own) options.onPlace(item, dropped);
      },
      onCancel: end,
    };
  };

  return {
    dragged,
    /** Returns the release, which cancels the drag of the item. */
    register: (item: SortableItem<Of>, element: HTMLElement) => {
      elements.set(item, element);
      if (draggedNow) items = sorted();
      return () => {
        elements.delete(item);
        if (draggedNow === item) cancelDrag?.();
        items = items.filter((each) => each !== item);
      };
    },
    /** Has a press on `grip` drag the item. Returns the release. */
    bindGrip: (item: SortableItem<Of>, grip: HTMLElement) =>
      bindPress(grip, (release) => start(item, elements.get(item) ?? grip, release)),
  };
};

export type Session<Of> = ReturnType<typeof createSession<Of>>;
