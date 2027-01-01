import { createContext, createEffect, createSignal, omit, useContext, type Accessor, type ParentProps } from "solid-js";

import { Popover, type Placer } from "@/web/ui/popover";
import { PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";
import { RovingFocus } from "@/web/ui/rovingFocus";

import { ToolbarsContext } from "./Root";

const BarContext = createContext<Accessor<"↑" | "↓" | undefined>>(() => undefined);

/** The key that leads to the toolbar around it, from the one that has the focus or would get it. */
export const useArrowToBar = () => useContext(BarContext);

/** Throws outside Toolbars. */
export const Bar = <const As extends PolymorphicAs = "div">(p: PolymorphicProps<As, ParentProps<{
  place: Placer;
  /** In pixels. */
  gap?: number;
  class?: string;
  "aria-label": string;
}>>) => {
  const wrappedProps = omit(p, "as", "children");
  const toolbars = useContext(ToolbarsContext);
  if (!toolbars) throw new Error("<Toolbars /> is not available");
  const [element, setElement] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  createEffect(element, (bar) => (bar ? toolbars.register(bar) : undefined));
  // From the start, as the focus tree asks whether the popover can be entered once it opens, and not again.
  const reached = () => {
    const bar = element();
    return bar === undefined || toolbars.reached(bar);
  };
  const arrow = () => {
    const bar = element();
    return bar && toolbars.arrowTo(bar);
  };
  return (
    <RovingFocus {...wrappedProps}
      as={PolymorphicAs.flatten(p.as, Popover.Placed)}
      ref={(own: HTMLElement) => setElement(() => own)}
      tabindex={reached() ? 0 : -1}
      role="toolbar"
    >
      <BarContext value={arrow}>{p.children}</BarContext>
    </RovingFocus>
  );
};
