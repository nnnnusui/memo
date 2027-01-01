import { createContext, createSignal, omit, useContext, type Accessor, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { Polymorphic, type PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";

import { createPlacement, placedStyle, type Placer, type PopoverAnchor } from "./createPlacement";
import { Layer, WhileOpen, type LayerProps } from "./Layer";

type GroupContextValue = { anchor: Accessor<PopoverAnchor>; shown: Accessor<boolean> };

const GroupContext = createContext<GroupContextValue | null>(null);

const GroupLayer = (p: LayerProps & { anchor: PopoverAnchor; onShown?: (element: HTMLElement) => void }) => {
  const wrappedProps = omit(p, "children", "onShown", "class");
  const [shown, setShown] = createSignal(false, { ownedWrite: true });
  return (
    <Layer {...wrappedProps}
      class={cn("top-0 left-0 size-0 border-0", p.class)}
      onShown={(element) => {
        setShown(true);
        p.onShown?.(element);
      }}
    >
      <GroupContext value={{ anchor: () => p.anchor, shown }}>{p.children}</GroupContext>
    </Layer>
  );
};

/** In place of Content, for several parts placed apart around one anchor, each a Popover.Placed. */
export const Group = (p: LayerProps & { onShown?: (element: HTMLElement) => void }) => (
  <WhileOpen anchor={p.anchor}>{(anchor) => <GroupLayer {...p} anchor={anchor()} />}</WhileOpen>
);

/** Throws outside a Popover.Group. */
export const Placed = <const As extends PolymorphicAs = "div">(p: PolymorphicProps<As, ParentProps<{
  place: Placer;
  /** In pixels. */
  gap?: number;
  class?: string;
  ref?: (element: HTMLElement) => void;
}>>) => {
  const wrappedProps = omit(p, "as", "place", "gap", "class", "ref");
  const group = useContext(GroupContext);
  if (!group) throw new Error("<Popover.Group /> is not available");
  const [element, setElement] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  const placement = createPlacement(() => ({
    element: group.shown() ? element() : undefined, anchor: group.anchor(), placer: p.place, gap: p.gap,
  }));
  return (
    <Polymorphic {...wrappedProps}
      as={p.as ?? "div"}
      ref={(own: HTMLElement) => {
        setElement(() => own);
        p.ref?.(own);
      }}
      class={cn("fixed", p.class)}
      style={placedStyle(placement())}
      data-side={placement()?.side}
    />
  );
};
