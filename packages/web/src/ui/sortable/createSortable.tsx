import { Portal, type JSX } from "@solidjs/web";
import { createContext, createEffect, createSignal, omit, Show, untrack, useContext, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { bindKeys } from "@/web/ui/keyGuide";
import { Polymorphic, type PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";

import type { Point } from "./bindPress";
import { createSession, type Session } from "./createSession";
import type { SortableItem, SortableList, SortablePlace } from "./placeAt";

/** `list` is the `of` of the list that it is in. */
export type Sorted<Of, Id extends string> = { list: Of; id: Id };

/** `after` is `null` for the start of the list. */
export type SortedPlace<Of, Id extends string> = { list: Of; after: Id | null };

/**
 * Unstyled: items that are put in another order, and into other lists, by dragging their grips. An item may hold a list
 * in turn. What changes the order is up to `onPlace`. Nothing goes into a list without an item.
 *
 * `Of` is what tells the lists apart for the caller.
 * @example
 *   const Tasks = createSortable<{ project: string }>();
 *   <Tasks onPlace={(task, place) => move(task.id, place.list.project, place.after)}>
 *     <Tasks.List of={{ project: "a" }}>
 *       <Tasks.Slot after={null} class="h-6 border" />
 *       <Tasks.Item id="1" as="li"><Tasks.Grip>⠿</Tasks.Grip>Task 1</Tasks.Item>
 *       <Tasks.Slot after="1" class="h-6 border" />
 *     </Tasks.List>
 *     <Tasks.Ghost>{(task) => task.id}</Tasks.Ghost>
 *   </Tasks>
 */
export const createSortable = <Of, Id extends string = string>() => {
  const SessionContext = createContext<Session<Of> | null>(null);
  const ListContext = createContext<SortableList<Of> | null>(null);
  const ItemContext = createContext<SortableItem<Of> | null>(null);

  const useSession = () => {
    const session = useContext(SessionContext);
    if (!session) throw new Error("A part of a sortable is outside its root");
    return session;
  };
  const sortedOf = ({ list, id }: SortableItem<Of>): Sorted<Of, Id> => ({ list: list.of, id: id as Id });
  const placeOf = ({ list, after }: SortablePlace<Of>): SortedPlace<Of, Id> => ({ list: list.of, after: after as Id | null });

  const Root = (p: ParentProps<{
    /** Every place that is not its own when left out. */
    canPlace?: (item: Sorted<Of, Id>, place: SortedPlace<Of, Id>) => boolean;
    onPlace: (item: Sorted<Of, Id>, place: SortedPlace<Of, Id>) => void;
    /** The level of the list that `point` asks for, where several end or start at one height. An outermost one is at 0. */
    levelAt?: (point: Point) => number | undefined;
  }>) => {
    const session = createSession<Of>({
      canPlace: (item, place) => p.canPlace?.(sortedOf(item), placeOf(place)) ?? true,
      onPlace: (item, place) => p.onPlace(sortedOf(item), placeOf(place)),
      levelAt: (point) => p.levelAt?.(point),
    });
    return <SessionContext value={session}>{p.children}</SessionContext>;
  };

  /** Draws nothing. In an item, the list is one that the item holds. */
  const List = (p: ParentProps<{ of: Of }>) => {
    const within = useContext(ItemContext) ?? undefined;
    const list: SortableList<Of> = {
      get of() {
        return p.of;
      },
      level: within ? within.list.level + 1 : 0,
      within,
    };
    return <ListContext value={list}>{p.children}</ListContext>;
  };

  /** Keeps its `id`, which no other item of its list has. `data-dragging` is there while it is dragged. */
  const Item = <const As extends PolymorphicAs = "div">(p: PolymorphicProps<As, ParentProps<{
    id: Id;
    ref?: (element: HTMLElement) => void;
  }>>) => {
    const wrappedProps = omit(p, "as", "id", "ref");
    const session = useSession();
    const list = useContext(ListContext);
    if (!list) throw new Error("An item of a sortable is outside its lists");
    const item: SortableItem<Of> = { id: untrack(() => p.id), list };
    const [element, setElement] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
    createEffect(element, (own) => own && session.register(item, own));
    return (
      <ItemContext value={item}>
        <Polymorphic {...wrappedProps}
          as={p.as ?? "div"}
          ref={(own: HTMLElement) => {
            setElement(() => own);
            p.ref?.(own);
          }}
          data-dragging={session.dragged()?.item === item ? "" : undefined}
        />
      </ItemContext>
    );
  };

  /** Drags the item that it is in. A press that does not move is a click on it. */
  const Grip = <const As extends PolymorphicAs = "div">(p: PolymorphicProps<As, ParentProps<{ class?: string }>>) => {
    const wrappedProps = omit(p, "as", "class");
    const session = useSession();
    const item = useContext(ItemContext);
    if (!item) throw new Error("A grip of a sortable is outside its items");
    const [element, setElement] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
    createEffect(element, (own) => {
      if (!own) return undefined;
      const releaseGrip = session.bindGrip(item, own);
      const releaseKeys = bindKeys(own, [{ trigger: "ドラッグ", guide: () => "並べ替える" }]);
      return () => {
        releaseGrip();
        releaseKeys();
      };
    });
    return (
      <Polymorphic {...wrappedProps}
        as={p.as ?? "div"}
        ref={(own: HTMLElement) => setElement(() => own)}
        class={cn("touch-none select-none cursor-grab data-[dragging]:cursor-grabbing", p.class)}
        data-dragging={session.dragged()?.item === item ? "" : undefined}
      />
    );
  };

  /** There only while what is dragged would go after the item `after` of the list around, or to its start for `null`. */
  const Slot = <const As extends PolymorphicAs = "div">(p: PolymorphicProps<As, ParentProps<{ after: Id | null }>>) => {
    const wrappedProps = omit(p, "as", "after");
    const session = useSession();
    const list = useContext(ListContext);
    const shown = () => {
      const place = session.dragged()?.place;
      return place !== undefined && place.list === list && place.after === p.after;
    };
    return <Show when={shown()}><Polymorphic {...wrappedProps} as={p.as ?? "div"} /></Show>;
  };

  /** Follows the pointer while an item is dragged. */
  const Ghost = (p: { class?: string; children: (item: Sorted<Of, Id>) => JSX.Element }) => {
    const session = useSession();
    return (
      <Show when={session.dragged()?.item}>
        {(item) => (
          <Portal>
            <div class={cn("pointer-events-none fixed top-0 left-0 z-50", p.class)}
              style={{ translate: `${(session.dragged()?.point.x ?? 0) + 12}px ${(session.dragged()?.point.y ?? 0) + 12}px` }}
              aria-hidden="true"
              data-testid="sortable-ghost"
            >
              {p.children(sortedOf(item()))}
            </div>
          </Portal>
        )}
      </Show>
    );
  };

  /** What is dragged now. For a part below the root. */
  const useDragged = (): (() => Sorted<Of, Id> | undefined) => {
    const session = useSession();
    return () => {
      const item = session.dragged()?.item;
      return item && sortedOf(item);
    };
  };

  return Object.assign(Root, { List, Item, Grip, Slot, Ghost, useDragged });
};
