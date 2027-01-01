import { createContext, omit, onSettled, useContext, type Accessor, type ParentProps } from "solid-js";

import { Popover, type Placer } from "@/web/ui/popover";
import { PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";
import { RovingFocus } from "@/web/ui/rovingFocus";

import { ToolbarsContext, type BarKey } from "./Root";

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
  const key: BarKey = Symbol("toolbar");
  let element: HTMLElement | undefined;
  onSettled(() => (element ? toolbars.register(key, element) : undefined));
  return (
    <RovingFocus {...wrappedProps}
      as={PolymorphicAs.flatten(p.as, Popover.Placed)}
      ref={(own: HTMLElement) => (element = own)}
      tabindex={toolbars.reached(key) ? 0 : -1}
      role="toolbar"
    >
      <BarContext value={() => toolbars.arrowTo(key)}>{p.children}</BarContext>
    </RovingFocus>
  );
};
