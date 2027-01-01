import { createEffect, createSignal, omit, useContext, type ParentProps } from "solid-js";

import { Popover, type Placer } from "@/web/ui/popover";
import { PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";
import { RovingFocus } from "@/web/ui/rovingFocus";

import { ToolbarsContext } from "./Root";

/** Throws outside Toolbars. */
export const Bar = <const As extends PolymorphicAs = "div">(p: PolymorphicProps<As, ParentProps<{
  place: Placer;
  /** In pixels. */
  gap?: number;
  class?: string;
  "aria-label": string;
}>>) => {
  const wrappedProps = omit(p, "as");
  const toolbars = useContext(ToolbarsContext);
  if (!toolbars) throw new Error("<Toolbars /> is not available");
  const [element, setElement] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  createEffect(element, (bar) => (bar ? toolbars.register(bar) : undefined));
  // From the start, as the focus tree asks whether the popover can be entered once it opens, and not again.
  const reached = () => {
    const bar = element();
    return bar === undefined || toolbars.reached(bar);
  };
  return (
    <RovingFocus {...wrappedProps}
      as={PolymorphicAs.flatten(p.as, Popover.Placed)}
      ref={(own: HTMLElement) => setElement(() => own)}
      tabindex={reached() ? 0 : -1}
      role="toolbar"
    />
  );
};
