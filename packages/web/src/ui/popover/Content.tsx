import { createContext, createSignal, omit, useContext, type Accessor } from "solid-js";

import { placeBeside, placeNear, type Placement } from "@/web/fn/place";

import { createPlacement, placedStyle, type Placer, type PopoverAnchor } from "./createPlacement";
import { Layer, WhileOpen, type LayerProps } from "./Layer";

type ContentProps = LayerProps & {
  /** In pixels. */
  gap?: number;
  /** `vertical`, below or above the anchor, by default. */
  axis?: "vertical" | "horizontal";
  /** In place of the placement that `axis` chooses. */
  place?: Placer | undefined;
};

const PlacementContext = createContext<Accessor<Placement | undefined>>();

/** Throws outside a Popover.Content. */
export const usePlacement = () => {
  const context = useContext(PlacementContext);
  if (!context) throw new Error("<Popover.Content /> is not available");
  return context;
};

const PlacedLayer = (p: ContentProps & { anchor: PopoverAnchor }) => {
  const wrappedProps = omit(p, "children", "gap", "axis", "place");
  const [element, setElement] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  const placement = createPlacement(() => ({
    element: element(),
    anchor: p.anchor,
    placer: p.place ?? (p.axis === "horizontal" ? placeBeside : placeNear),
    gap: p.gap,
  }));
  return (
    // Not scrolled itself, so that Popover.Arrow can stick out of it.
    <Layer {...wrappedProps}
      onShown={(shown) => setElement(() => shown)}
      style={placedStyle(placement())}
      data-side={placement()?.side}
    >
      <PlacementContext value={placement}>{p.children}</PlacementContext>
    </Layer>
  );
};

/** `data-side` is its side of the anchor. Long content has to scroll in an element of the children. */
export const Content = (p: ContentProps) => (
  <WhileOpen anchor={p.anchor}>{(anchor) => <PlacedLayer {...p} anchor={anchor()} />}</WhileOpen>
);
