import { omit, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { Polymorphic, type PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";

/** Of a block. `data-picked` is for while it is picked up, and `data-dragging` for while it is dragged. */
export const StyleMovable = <As extends PolymorphicAs = "div">(p: PolymorphicProps<As, ParentProps<{ class?: string }>>) => {
  const wrappedProps = omit(p, "as", "class");
  return (
    <Polymorphic {...wrappedProps}
      as={p.as ?? "div"}
      class={cn(
        "data-[dragging]:opacity-40 outline-1 outline-dashed outline-transparent data-[dragging]:outline-dim",
        "data-[picked]:outline-link outline-offset-2",
        p.class,
      )}
    />
  );
};
