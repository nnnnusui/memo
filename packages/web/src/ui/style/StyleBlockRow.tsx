import { omit, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { Polymorphic, type PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";

/**
 * The grid of the outermost body, the gutter on the left and the text on the right, is shared through a subgrid at each
 * level by every body embedded in it, so that the text of a section lines up with the text around it instead of being
 * indented. The gutter is as wide as the most rails that stand side by side there.
 */
export const StyleBlockRow = <As extends PolymorphicAs = "div">(p: PolymorphicProps<As, ParentProps<{ class?: string }>>) => {
  const wrappedProps = omit(p, "as", "class");
  return (
    <Polymorphic {...wrappedProps}
      as={p.as ?? "div"}
      class={cn("col-span-2 grid grid-cols-subgrid gap-y-2", p.class)}
    />
  );
};
